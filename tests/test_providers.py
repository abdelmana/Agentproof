"""Provider adapters: neutral history <-> native formats, and response parsing (no network)."""
from types import SimpleNamespace as NS

import pytest

from crashtest import providers
from crashtest.providers import (AnthropicProvider, OpenAIProvider, ProviderError, to_anthropic_messages,
                                 to_openai_messages)

IMG = b"\xff\xd8\xff\xe0fakejpeg"
HISTORY = [
    {"role": "user", "content": [{"text": "TÂCHE : acheter"}, {"image": {"format": "jpeg", "source": {"bytes": IMG}}}]},
    {"role": "assistant", "content": [{"text": "Je clique."},
                                      {"toolUse": {"toolUseId": "t1", "name": "cliquer", "input": {"element": 2}}}]},
    {"role": "user", "content": [{"toolResult": {"toolUseId": "t1", "content": [{"text": "Échec"}], "status": "error"}},
                                 {"text": "=== OBSERVATION ==="}]},
]
TOOLS = [{"name": "cliquer", "description": "Cliquer", "schema": {"type": "object", "properties": {}}}]


def test_to_anthropic_messages_maps_every_block():
    out = to_anthropic_messages(HISTORY)
    user, assistant, result = out
    assert user["content"][1] == {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                                            "data": "/9j/4GZha2VqcGVn"}}
    assert assistant["content"][1] == {"type": "tool_use", "id": "t1", "name": "cliquer", "input": {"element": 2}}
    assert result["content"][0]["type"] == "tool_result"          # tool results come first in the user turn
    assert result["content"][0]["is_error"] is True


def test_anthropic_replays_raw_content_unchanged():
    raw = [NS(type="thinking", thinking="", signature="sig")]
    history = [{"role": "assistant", "content": [], "raw": raw, "raw_type": "anthropic"}]
    assert to_anthropic_messages(history)[0]["content"] is raw


def test_to_openai_messages_emits_tool_messages():
    out = to_openai_messages("SYS", HISTORY)
    assert out[0] == {"role": "system", "content": "SYS"}
    assert out[1]["content"][1]["image_url"]["url"].startswith("data:image/jpeg;base64,")
    assert out[2]["tool_calls"][0]["function"] == {"name": "cliquer", "arguments": '{"element": 2}'}
    assert out[3] == {"role": "tool", "tool_call_id": "t1", "content": "Échec"}
    assert out[4]["role"] == "user"


class FakeAnthropicClient:
    def __init__(self, response):
        self.calls = []
        self.messages = NS(create=self._create)
        self.beta = NS(messages=NS(create=self._create))
        self.response = response

    def _create(self, **params):
        self.calls.append(params)
        return self.response


def test_anthropic_chat_parses_tool_use_and_cached_usage():
    response = NS(content=[NS(type="text", text="ok"), NS(type="tool_use", id="tu", name="cliquer", input={"element": 1})],
                  usage=NS(input_tokens=100, output_tokens=20, cache_creation_input_tokens=1000, cache_read_input_tokens=10000),
                  stop_reason="tool_use")
    provider = AnthropicProvider("anthropic", {"type": "anthropic"})
    provider._client = FakeAnthropicClient(response)
    result = provider.chat("claude-sonnet-5-5", "SYS", HISTORY, TOOLS, 1024)
    params = provider._client.calls[0]
    assert params["fallbacks"] == "default" and params["betas"] == ["server-side-fallback-2026-07-01"]
    assert params["cache_control"] == {"type": "ephemeral"} and params["max_tokens"] == 16000
    assert result.tool_calls[0].name == "cliquer" and result.tool_calls[0].input == {"element": 1}
    assert result.usage == {"input": 100 + 1250 + 1000, "output": 20}
    assert result.assistant["raw"] is response.content and provider.append_only


def test_openai_chat_parses_tool_calls_and_bad_json():
    call = NS(id="c1", function=NS(name="saisir", arguments="{not json"))
    response = NS(choices=[NS(message=NS(content=None, tool_calls=[call]), finish_reason="tool_calls")],
                  usage=NS(prompt_tokens=50, completion_tokens=7))
    provider = OpenAIProvider("openai", {"type": "openai"})
    captured = {}
    provider._client = NS(chat=NS(completions=NS(create=lambda **p: captured.update(p) or response)))
    result = provider.chat("some-model", "SYS", HISTORY, TOOLS, 512)
    assert captured["max_completion_tokens"] == 512 and captured["parallel_tool_calls"] is False
    assert result.tool_calls[0].input == {} and result.usage == {"input": 50, "output": 7}


def test_registry_rejects_unknown_provider_and_type():
    with pytest.raises(ProviderError):
        providers.get({"providers": {}}, "nope")
    with pytest.raises(ProviderError):
        providers.get({"providers": {"x": {"type": "carrier-pigeon"}}}, "x")
    p = providers.get({"providers": {"local": {"type": "openai_compatible", "base_url": "http://localhost:11434/v1"}}}, "local")
    assert p.MAX_TOKENS_PARAM == "max_tokens"
