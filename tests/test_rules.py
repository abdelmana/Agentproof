"""Business rules: safety guards, statistics, verdict codes, cron, configuration."""
from pathlib import Path

import pytest

from types import SimpleNamespace as NS

from crashtest import agent, audit, config, report
from portal import catalog, launching, safety, scheduler, serial, stats

ROOT = Path(__file__).resolve().parent.parent


def test_real_looking_emails_are_flagged_but_test_domains_are_not():
    found = safety.real_emails(["john@example.com", "Write to mary.smith@company.com"], ["example.com"])
    assert found == ["mary.smith@company.com"]


def test_wilson_interval_and_reliability():
    low, high = stats.wilson(5, 10)
    assert low < 50 < high and 0 <= low and high <= 100
    assert stats.wilson(0, 0) == (None, None)
    assert [stats.reliability(n) for n in (1, 3, 5)] == ["indicatif", "fiable", "publiable"]
    assert [stats.grade(s) for s in (90, 75, 55, 35, 10, None)] == ["A", "B", "C", "D", "E", None]


@pytest.mark.parametrize("run,code", [
    ({"error": "boom", "success": False, "outcome": {"fin": "erreur"}}, "erreur_technique"),
    ({"success": True, "outcome": {"fin": "terminer"}}, "reussi"),
    ({"success": False, "outcome": {"fin": "terminer"}}, "fausse_reussite"),
    ({"success": False, "outcome": {"fin": "abandonner", "motif": "captcha"}}, "bloque_captcha"),
    ({"success": False, "judge": {"verdict": "incertain"}, "outcome": {"fin": "terminer"}}, "a_verifier"),
    ({"success": False, "outcome": {"fin": "max_etapes"}}, "limite_etapes"),
    ({"success": False, "outcome": {"fin": "abandonner", "motif": "element_introuvable"}}, "bloque_element"),
])
def test_verdict_codes(run, code):
    assert report.verdict_code(run) == code


def test_cron_preview_and_validation():
    assert len(scheduler.next_fires("0 7 * * 1-5", n=3)) == 3
    assert scheduler.fires_per_month("0 3 * * *") in (29, 30, 31)
    with pytest.raises(scheduler.CronError):
        scheduler.trigger_for("99 * * *")


def test_example_config_loads_with_every_provider_type():
    cfg = config.load(ROOT / "config.example.toml")
    types = {p["type"] for p in cfg["providers"].values()}
    assert types == {"bedrock", "anthropic", "openai", "openai_compatible"}
    assert all(a["provider"] in cfg["providers"] for a in cfg["raw_agents"])
    assert cfg["judge"]["provider"] in cfg["providers"]


def test_legacy_aws_section_becomes_a_bedrock_provider(tmp_path):
    legacy = tmp_path / "config.toml"
    legacy.write_text('[aws]\nprofile = "p"\nregion = "eu-west-1"\n[[agents]]\nname = "A"\nmodel_id = "m"\n'
                      '[[tasks]]\nname = "T"\nstart_url = "http://x"\ninstruction = "do it"\n', encoding="utf-8")
    cfg = config.load(legacy)
    assert cfg["providers"]["bedrock"] == {"type": "bedrock", "aws_profile": "p", "region": "eu-west-1",
                                           "read_timeout": 120, "max_attempts": 5}
    assert cfg["raw_agents"][0]["provider"] == "bedrock"


def test_unknown_provider_on_an_agent_is_rejected(tmp_path):
    bad = tmp_path / "config.toml"
    bad.write_text('[providers.a]\ntype = "anthropic"\n[[agents]]\nname = "X"\nprovider = "zzz"\nmodel_id = "m"\n', encoding="utf-8")
    with pytest.raises(config.ConfigError):
        config.load(bad, require_tasks=False)


def test_terminal_tools_map_to_internal_outcome_codes():
    assert agent.terminal_outcome("give_up", {"cause": "element_not_found", "details": "d"}) == \
        {"fin": "abandonner", "motif": "element_introuvable", "details": "d"}
    assert agent.terminal_outcome("finish", {"summary": "done"}) == {"fin": "terminer", "motif": "", "details": "done"}
    assert agent.terminal_outcome("abandonner", {"motif": "page_bloquee", "details": "x"})["motif"] == "page_bloquee"
    assert {t["name"] for t in agent.TOOLS} == {"click", "type", "select_option", "scroll", "wait", "go_back",
                                                 "finish", "give_up"}


def test_issue_kinds_accept_english_and_legacy_french_labels():
    for label in audit.RULES:
        assert label in catalog.ISSUE_KINDS
    for fr, en in audit.LEGACY_LABELS.items():
        assert catalog.ISSUE_KINDS[fr] == catalog.ISSUE_KINDS[en]
    label, advice = serial.issue_text("captcha", "CAPTCHA / vérification anti-robot", "Les agents légitimes...")
    assert label == "CAPTCHA / anti-bot check" and advice.startswith("Legitimate agents")


def test_compose_instruction_format():
    task = NS(instruction="Buy it. ", test_data={"Name": "John Test", "Email": "john@example.com"},
              safety_level="jusqu_au_seuil", stop_point=" the payment page ")
    rule = catalog.SAFETY_LEVELS["jusqu_au_seuil"]["rule"]
    assert launching.compose_instruction(task) == (
        "Buy it.\n\nTest data:\n- Name: John Test\n- Email: john@example.com\n\n" + rule
        + "\n\nStop point: the payment page")
    bare = NS(instruction="Look.", test_data={}, safety_level="lecture_seule", stop_point="")
    assert launching.compose_instruction(bare) == "Look.\n\n" + catalog.SAFETY_LEVELS["lecture_seule"]["rule"]
