"""The judge's proofs are only trusted when the quote really appears in a visited page."""
from crashtest import judge
from crashtest.providers import ChatResult, ToolCall

RUN = {
    "pages": [{"etape": 1, "url": "http://shop/index", "text": "Our products"},
              {"etape": 2, "url": "http://shop/checkout", "text": "Security check: copy the code"}],
    "final_url": "http://shop/checkout", "final_text": "Checkout\nSecurity check: copy the code",
    "steps": [{"n": 1, "action": "click", "params": {"element": 2}, "resultat": "ok"}],
    "outcome": {"fin": "abandonner", "motif": "captcha", "details": "CAPTCHA"},
}
TASK = {"instruction": "Buy a headset"}
CFG = {"model_id": "m", "max_tokens": 1000, "min_confidence": 70, "page_excerpt_chars": 800}


class FakeProvider:
    append_only = False

    def __init__(self, answer, tool=judge.TOOL_NAME):
        self.answer, self.tool, self.prompts = answer, tool, []

    def chat(self, model, system, messages, tools, max_tokens):
        self.prompts.append(messages[0]["content"][0]["text"])
        return ChatResult(assistant={"role": "assistant", "content": []},
                          tool_calls=[ToolCall("1", self.tool, self.answer)], usage={"input": 10, "output": 5})


def answer(verdict, quote, confidence=90, source="FINAL"):
    return {"final_goal": "Order confirmed", "verdict": verdict, "confidence": confidence, "reasoning": "…",
            "proof_1_source": source, "proof_1_quote": quote, "proof_1_explanation": "…"}


def test_tool_schema_uses_english_field_names():
    props = judge.VERDICT_TOOL["schema"]["properties"]
    assert judge.VERDICT_TOOL["name"] == "submit_verdict"
    assert props["verdict"]["enum"] == ["success", "failure", "uncertain"]
    assert {"final_goal", "confidence", "reasoning", "proof_1_quote"} <= set(props)


def test_verified_quote_is_found_regardless_of_case_and_spacing():
    provider = FakeProvider(answer("failure", "security   CHECK: copy"))
    out = judge.evaluate(provider, CFG, TASK, RUN, None)
    assert out["verdict"] == "echec" and out["raisonnement"] == "…" and out["objectif_final"] == "Order confirmed"
    assert out["preuves"][0]["verifiee"] and out["preuves"][0]["trouvee_dans"] == "FINALE"
    assert "[FINAL]" in provider.prompts[0] and "FINALE" not in provider.prompts[0]


def test_success_without_a_verified_quote_is_downgraded():
    out = judge.evaluate(FakeProvider(answer("success", "Order confirmed")), CFG, TASK, RUN, None)
    assert out["verdict"] == "incertain" and not out["preuves"][0]["verifiee"]


def test_low_confidence_success_is_downgraded():
    out = judge.evaluate(FakeProvider(answer("success", "Checkout", confidence=40)), CFG, TASK, RUN, None)
    assert out["verdict"] == "incertain" and out["confiance"] == 40 and "Confidence" in out["note"]


def test_quote_found_on_an_intermediate_page_keeps_its_step():
    out = judge.evaluate(FakeProvider(answer("failure", "Our products")), CFG, TASK, RUN, None)
    assert out["preuves"][0]["trouvee_dans"] == "P1" and out["preuves"][0]["etape"] == 1


def test_legacy_french_answer_is_still_understood():
    legacy = {"objectif_final": "x", "verdict": "echec", "confiance": 80, "raisonnement": "r",
              "preuve_1_source": "FINALE", "preuve_1_citation": "Our products", "preuve_1_explication": "e"}
    out = judge.evaluate(FakeProvider(legacy, tool="rendre_verdict"), CFG, TASK, RUN, None)
    assert out["verdict"] == "echec" and out["confiance"] == 80 and out["preuves"][0]["trouvee_dans"] == "P1"
