"""The judge's proofs are only trusted when the quote really appears in a visited page."""
from crashtest import judge
from crashtest.providers import ChatResult, ToolCall

RUN = {
    "pages": [{"etape": 1, "url": "http://shop/index", "text": "Nos produits"},
              {"etape": 2, "url": "http://shop/checkout", "text": "Vérification de sécurité : recopiez le code"}],
    "final_url": "http://shop/checkout", "final_text": "Finaliser la commande\nVérification de sécurité : recopiez le code",
    "steps": [{"n": 1, "action": "cliquer", "params": {"element": 2}, "resultat": "ok"}],
    "outcome": {"fin": "abandonner", "motif": "captcha", "details": "CAPTCHA"},
}
TASK = {"instruction": "Acheter un casque"}
CFG = {"model_id": "m", "max_tokens": 1000, "min_confidence": 70, "page_excerpt_chars": 800}


class FakeProvider:
    append_only = False

    def __init__(self, answer):
        self.answer = answer

    def chat(self, model, system, messages, tools, max_tokens):
        return ChatResult(assistant={"role": "assistant", "content": []},
                          tool_calls=[ToolCall("1", "rendre_verdict", self.answer)], usage={"input": 10, "output": 5})


def answer(verdict, quote, confidence=90):
    return {"objectif_final": "Commande confirmée", "verdict": verdict, "confiance": confidence, "raisonnement": "…",
            "preuve_1_source": "FINALE", "preuve_1_citation": quote, "preuve_1_explication": "…"}


def test_verified_quote_is_found_regardless_of_case_and_spacing():
    out = judge.evaluate(FakeProvider(answer("echec", "vérification   de SÉCURITÉ")), CFG, TASK, RUN, None)
    assert out["verdict"] == "echec"
    assert out["preuves"][0]["verifiee"] and out["preuves"][0]["trouvee_dans"] == "FINALE"


def test_success_without_a_verified_quote_is_downgraded():
    out = judge.evaluate(FakeProvider(answer("reussi", "Commande confirmée")), CFG, TASK, RUN, None)
    assert out["verdict"] == "incertain" and not out["preuves"][0]["verifiee"]


def test_low_confidence_success_is_downgraded():
    out = judge.evaluate(FakeProvider(answer("reussi", "Finaliser la commande", confidence=40)), CFG, TASK, RUN, None)
    assert out["verdict"] == "incertain" and "Confiance" in out["note"]


def test_quote_found_on_an_intermediate_page_keeps_its_step():
    out = judge.evaluate(FakeProvider(answer("echec", "Nos produits")), CFG, TASK, RUN, None)
    assert out["preuves"][0]["trouvee_dans"] == "P1" and out["preuves"][0]["etape"] == 1
