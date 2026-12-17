"""Model providers behind one small interface.

Every provider speaks the same neutral conversation format (shaped like the Bedrock Converse API):

* user content blocks: ``{"text": ...}``, ``{"image": {"format": "jpeg", "source": {"bytes": b"..."}}}``,
  ``{"toolResult": {"toolUseId": ..., "content": [{"text": ...}], "status": "success"|"error"}}``
* assistant messages: ``{"role": "assistant", "content": [{"text": ...}, {"toolUse": {...}}], "raw": ...}``
  where ``raw`` keeps the provider-native content so it can be replayed unchanged.

``Provider.chat`` returns a :class:`ChatResult`; the agent loop and the judge never see an SDK object.

Supported types (declared in ``config.toml`` under ``[providers.<id>]``):

* ``bedrock``            AWS Bedrock Converse API (any tool-capable model: Claude, Nova, Llama, Mistral...)
* ``anthropic``          Anthropic API (official ``anthropic`` SDK)
* ``openai``             OpenAI API (official ``openai`` SDK)
* ``openai_compatible``  any OpenAI-compatible endpoint: Mistral, Gemini, Groq, OpenRouter, Ollama, vLLM...

Credentials never live in the config: providers read them from environment variables (``.env``).
"""
from __future__ import annotations

import base64
import json
import os
import threading
from dataclasses import dataclass, field

TYPES = ("bedrock", "anthropic", "openai", "openai_compatible")


class ProviderError(Exception):
    pass


@dataclass
class ToolCall:
    id: str
    name: str
    input: dict


@dataclass
class ChatResult:
    assistant: dict                      # neutral assistant message to append to the history
    tool_calls: list[ToolCall] = field(default_factory=list)
    text: str = ""
    usage: dict = field(default_factory=lambda: {"input": 0, "output": 0})
    stop: str = ""                       # "tool_use", "end_turn", "max_tokens", "refusal"...


def neutral_tools(specs):
    """Tools as provider-neutral dicts: {"name", "description", "schema"}."""
    return [{"name": s["name"], "description": s["description"], "schema": s["schema"]} for s in specs]


class Provider:
    """Base class. ``append_only`` providers must receive the history exactly as it was produced."""

    type = ""
    append_only = False

    def __init__(self, pid: str, cfg: dict):
        self.id = pid
        self.cfg = cfg

    def label(self):
        return self.cfg.get("label") or self.id

    def chat(self, model: str, system: str, messages: list, tools: list, max_tokens: int) -> ChatResult:
        raise NotImplementedError

    def list_models(self) -> list[dict]:
        return []

    def status(self) -> dict:
        return {"ok": True, "detail": ""}

    def _api_key(self):
        env = self.cfg.get("api_key_env", "")
        return os.environ.get(env) if env else None


# --------------------------------------------------------------------------------------- Bedrock
class BedrockProvider(Provider):
    type = "bedrock"

    def __init__(self, pid, cfg):
        super().__init__(pid, cfg)
        self._client = None

    def _session(self):
        import boto3
        profile = self.cfg.get("aws_profile") or None
        return boto3.Session(profile_name=profile, region_name=self.cfg.get("region") or None)

    def client(self):
        if self._client is None:
            from botocore.config import Config
            self._client = self._session().client("bedrock-runtime", config=Config(
                read_timeout=int(self.cfg.get("read_timeout", 120)),
                retries={"max_attempts": int(self.cfg.get("max_attempts", 5)), "mode": "adaptive"},
            ))
        return self._client

    def chat(self, model, system, messages, tools, max_tokens):
        body = [{"role": m["role"], "content": m["content"]} for m in messages]
        extra = {"toolConfig": {"tools": [{"toolSpec": {"name": t["name"], "description": t["description"],
                                                        "inputSchema": {"json": t["schema"]}}} for t in tools]}} if tools else {}
        response = self.client().converse(modelId=model, system=[{"text": system}], messages=body,
                                          inferenceConfig={"maxTokens": int(max_tokens)}, **extra)
        message = response["output"]["message"]
        calls = [ToolCall(b["toolUse"]["toolUseId"], b["toolUse"]["name"], dict(b["toolUse"]["input"]))
                 for b in message["content"] if "toolUse" in b]
        text = " ".join(b["text"] for b in message["content"] if "text" in b).strip()
        return ChatResult(assistant={"role": "assistant", "content": message["content"]}, tool_calls=calls, text=text,
                          usage={"input": response["usage"]["inputTokens"], "output": response["usage"]["outputTokens"]},
                          stop=response.get("stopReason", ""))

    def list_models(self):
        from botocore.config import Config
        client = self._session().client("bedrock", config=Config(read_timeout=30, retries={"max_attempts": 3}))
        models, seen, token = [], set(), None
        while True:
            page = client.list_inference_profiles(maxResults=100, **({"nextToken": token} if token else {}))
            for p in page.get("inferenceProfileSummaries", []):
                pid = p["inferenceProfileId"]
                if pid not in seen:
                    seen.add(pid)
                    vendor = pid.split(".")[1] if pid.count(".") >= 2 else pid.split(".")[0]
                    models.append({"id": pid, "name": p.get("inferenceProfileName", pid), "vendor": vendor})
            token = page.get("nextToken")
            if not token:
                break
        for m in client.list_foundation_models(byOutputModality="TEXT").get("modelSummaries", []):
            if "ON_DEMAND" in m.get("inferenceTypesSupported", []) and m["modelId"] not in seen:
                models.append({"id": m["modelId"], "name": m.get("modelName", m["modelId"]),
                               "vendor": m.get("providerName", "")})
        return sorted(models, key=lambda m: (m["vendor"], m["name"]))

    def status(self):
        try:
            import boto3
            profile = self.cfg.get("aws_profile")
            if profile and profile not in boto3.Session().available_profiles:
                return {"ok": False, "detail": f"AWS profile « {profile} » not found"}
        except ImportError:
            return {"ok": False, "detail": "boto3 is not installed"}
        return {"ok": True, "detail": f"AWS profile {self.cfg.get('aws_profile') or '(default chain)'} · {self.cfg.get('region', '')}"}


# --------------------------------------------------------------------------------------- Anthropic
def to_anthropic_messages(messages):
    """Neutral history -> Anthropic Messages API content blocks."""
    out = []
    for m in messages:
        if m["role"] == "assistant":
            raw = m.get("raw")
            if raw is not None and m.get("raw_type") == "anthropic":
                out.append({"role": "assistant", "content": raw})   # replayed unchanged (thinking blocks)
                continue
            blocks = []
            for b in m["content"]:
                if "text" in b and b["text"]:
                    blocks.append({"type": "text", "text": b["text"]})
                elif "toolUse" in b:
                    tu = b["toolUse"]
                    blocks.append({"type": "tool_use", "id": tu["toolUseId"], "name": tu["name"], "input": tu["input"]})
            out.append({"role": "assistant", "content": blocks})
            continue
        blocks = []
        for b in m["content"]:
            if "toolResult" in b:
                tr = b["toolResult"]
                blocks.append({"type": "tool_result", "tool_use_id": tr["toolUseId"],
                               "content": [{"type": "text", "text": c.get("text", "")} for c in tr["content"]],
                               "is_error": tr.get("status") == "error"})
            elif "image" in b:
                img = b["image"]
                blocks.append({"type": "image", "source": {
                    "type": "base64", "media_type": f"image/{img.get('format', 'jpeg')}",
                    "data": base64.standard_b64encode(img["source"]["bytes"]).decode("ascii")}})
            elif "text" in b:
                blocks.append({"type": "text", "text": b["text"]})
        out.append({"role": "user", "content": blocks})
    return out


class AnthropicProvider(Provider):
    """Anthropic API. History is append-only so thinking blocks stay valid; prompt caching keeps it cheap."""

    type = "anthropic"
    append_only = True
    FALLBACK_MODELS = ("claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5")

    def __init__(self, pid, cfg):
        super().__init__(pid, cfg)
        self._client = None

    def client(self):
        if self._client is None:
            try:
                import anthropic
            except ImportError as exc:
                raise ProviderError("The `anthropic` package is not installed (pip install anthropic).") from exc
            key = self._api_key()
            kwargs = {"api_key": key} if key else {}
            if self.cfg.get("base_url"):
                kwargs["base_url"] = self.cfg["base_url"]
            self._client = anthropic.Anthropic(max_retries=int(self.cfg.get("max_retries", 3)), **kwargs)
        return self._client

    def chat(self, model, system, messages, tools, max_tokens):
        params = {
            "model": model,
            "max_tokens": max(int(max_tokens), int(self.cfg.get("min_max_tokens", 16000))),
            "system": system,
            "messages": to_anthropic_messages(messages),
        }
        if tools:
            params["tools"] = [{"name": t["name"], "description": t["description"], "input_schema": t["schema"]} for t in tools]
        if self.cfg.get("prompt_cache", True):
            params["cache_control"] = {"type": "ephemeral"}
        if self.cfg.get("effort"):
            params["output_config"] = {"effort": self.cfg["effort"]}
        client = self.client()
        if self.cfg.get("fallbacks", True) and model in self.FALLBACK_MODELS:
            # Server-side refusal fallback: a declined request is re-run on a fallback model in the same call.
            response = client.beta.messages.create(betas=["server-side-fallback-2026-07-01"], fallbacks="default", **params)
        else:
            response = client.messages.create(**params)

        neutral, calls, texts = [], [], []
        for block in response.content:
            if block.type == "text":
                texts.append(block.text)
                neutral.append({"text": block.text})
            elif block.type == "tool_use":
                calls.append(ToolCall(block.id, block.name, dict(block.input)))
                neutral.append({"toolUse": {"toolUseId": block.id, "name": block.name, "input": dict(block.input)}})
        u = response.usage
        cache_write = getattr(u, "cache_creation_input_tokens", 0) or 0
        cache_read = getattr(u, "cache_read_input_tokens", 0) or 0
        # Input expressed in "full-price token equivalents" so cost estimates stay right with caching.
        billed_input = u.input_tokens + round(cache_write * 1.25) + round(cache_read * 0.1)
        return ChatResult(
            assistant={"role": "assistant", "content": neutral, "raw": response.content, "raw_type": "anthropic"},
            tool_calls=calls, text=" ".join(texts).strip(),
            usage={"input": billed_input, "output": u.output_tokens}, stop=response.stop_reason or "",
        )

    def list_models(self):
        return [{"id": m.id, "name": getattr(m, "display_name", m.id), "vendor": "anthropic"}
                for m in self.client().models.list()]

    def status(self):
        if self.cfg.get("api_key_env") and not self._api_key():
            return {"ok": False, "detail": f"{self.cfg['api_key_env']} is not set"}
        return {"ok": True, "detail": "API key found" if self._api_key() else "SDK default credentials"}


# --------------------------------------------------------------------------------------- OpenAI
def to_openai_messages(system, messages):
    """Neutral history -> Chat Completions messages (tool results become role="tool" messages)."""
    out = [{"role": "system", "content": system}]
    for m in messages:
        if m["role"] == "assistant":
            text = " ".join(b["text"] for b in m["content"] if b.get("text")).strip()
            calls = [{"id": b["toolUse"]["toolUseId"], "type": "function",
                      "function": {"name": b["toolUse"]["name"], "arguments": json.dumps(b["toolUse"]["input"])}}
                     for b in m["content"] if "toolUse" in b]
            msg = {"role": "assistant", "content": text or None}
            if calls:
                msg["tool_calls"] = calls
            out.append(msg)
            continue
        parts = []
        for b in m["content"]:
            if "toolResult" in b:
                tr = b["toolResult"]
                out.append({"role": "tool", "tool_call_id": tr["toolUseId"],
                            "content": " ".join(c.get("text", "") for c in tr["content"])})
            elif "image" in b:
                data = base64.standard_b64encode(b["image"]["source"]["bytes"]).decode("ascii")
                parts.append({"type": "image_url", "image_url": {"url": f"data:image/{b['image'].get('format', 'jpeg')};base64,{data}"}})
            elif "text" in b:
                parts.append({"type": "text", "text": b["text"]})
        if parts:
            out.append({"role": "user", "content": parts})
    return out


def parse_arguments(raw):
    try:
        value = json.loads(raw or "{}")
        return value if isinstance(value, dict) else {}
    except (TypeError, ValueError):
        return {}


class OpenAIProvider(Provider):
    type = "openai"
    MAX_TOKENS_PARAM = "max_completion_tokens"

    def __init__(self, pid, cfg):
        super().__init__(pid, cfg)
        self._client = None

    def client(self):
        if self._client is None:
            try:
                import openai
            except ImportError as exc:
                raise ProviderError("The `openai` package is not installed (pip install openai).") from exc
            kwargs = {"max_retries": int(self.cfg.get("max_retries", 3))}
            key = self._api_key()
            if key:
                kwargs["api_key"] = key
            elif self.type == "openai_compatible":
                kwargs["api_key"] = "not-needed"   # local servers (Ollama, vLLM) ignore the key
            if self.cfg.get("base_url"):
                kwargs["base_url"] = self.cfg["base_url"]
            self._client = openai.OpenAI(**kwargs)
        return self._client

    def chat(self, model, system, messages, tools, max_tokens):
        params = {
            "model": model,
            "messages": to_openai_messages(system, messages),
            self.cfg.get("max_tokens_param", self.MAX_TOKENS_PARAM): int(max_tokens),
        }
        if tools:
            params["tools"] = [{"type": "function", "function": {"name": t["name"], "description": t["description"],
                                                                 "parameters": t["schema"]}} for t in tools]
            params["tool_choice"] = "auto"
        if tools and self.type == "openai":
            params["parallel_tool_calls"] = False      # one browser action per turn
        response = self.client().chat.completions.create(**params)
        choice = response.choices[0]
        msg = choice.message
        calls = [ToolCall(tc.id, tc.function.name, parse_arguments(tc.function.arguments)) for tc in (msg.tool_calls or [])]
        neutral = ([{"text": msg.content}] if msg.content else []) + [
            {"toolUse": {"toolUseId": c.id, "name": c.name, "input": c.input}} for c in calls]
        usage = response.usage
        return ChatResult(assistant={"role": "assistant", "content": neutral}, tool_calls=calls, text=(msg.content or "").strip(),
                          usage={"input": getattr(usage, "prompt_tokens", 0) or 0, "output": getattr(usage, "completion_tokens", 0) or 0},
                          stop=choice.finish_reason or "")

    def list_models(self):
        return sorted(({"id": m.id, "name": m.id, "vendor": self.id} for m in self.client().models.list()),
                      key=lambda m: m["id"])

    def status(self):
        if self.cfg.get("api_key_env") and not self._api_key():
            return {"ok": False, "detail": f"{self.cfg['api_key_env']} is not set"}
        target = self.cfg.get("base_url") or "api.openai.com"
        return {"ok": True, "detail": target}


class OpenAICompatibleProvider(OpenAIProvider):
    type = "openai_compatible"
    MAX_TOKENS_PARAM = "max_tokens"


CLASSES = {"bedrock": BedrockProvider, "anthropic": AnthropicProvider, "openai": OpenAIProvider,
           "openai_compatible": OpenAICompatibleProvider}

# --------------------------------------------------------------------------------------- registry
_lock = threading.Lock()
_cache: dict[tuple, Provider] = {}


def get(cfg: dict, provider_id: str) -> Provider:
    """Provider instance for an id declared in config (cached per configuration)."""
    providers = cfg.get("providers", {})
    if provider_id not in providers:
        raise ProviderError(f"Unknown provider « {provider_id} ». Declare it under [providers.{provider_id}] in config.toml.")
    pcfg = providers[provider_id]
    key = (provider_id, json.dumps(pcfg, sort_keys=True, default=str))
    with _lock:
        if key not in _cache:
            kind = pcfg.get("type")
            if kind not in CLASSES:
                raise ProviderError(f"Provider « {provider_id} »: unknown type « {kind} » (expected one of {', '.join(TYPES)}).")
            _cache[key] = CLASSES[kind](provider_id, pcfg)
        return _cache[key]
