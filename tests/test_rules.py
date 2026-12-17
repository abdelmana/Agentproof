"""Business rules: safety guards, statistics, verdict codes, cron, configuration."""
from pathlib import Path

import pytest

from crashtest import config, report
from portal import safety, scheduler, stats

ROOT = Path(__file__).resolve().parent.parent


def test_real_looking_emails_are_flagged_but_test_domains_are_not():
    found = safety.real_emails(["jean@example.com", "Écris à marie.dupont@entreprise.fr"], ["example.com"])
    assert found == ["marie.dupont@entreprise.fr"]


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
                      '[[tasks]]\nname = "T"\nstart_url = "http://x"\ninstruction = "faire"\n', encoding="utf-8")
    cfg = config.load(legacy)
    assert cfg["providers"]["bedrock"] == {"type": "bedrock", "aws_profile": "p", "region": "eu-west-1",
                                           "read_timeout": 120, "max_attempts": 5}
    assert cfg["raw_agents"][0]["provider"] == "bedrock"


def test_unknown_provider_on_an_agent_is_rejected(tmp_path):
    bad = tmp_path / "config.toml"
    bad.write_text('[providers.a]\ntype = "anthropic"\n[[agents]]\nname = "X"\nprovider = "zzz"\nmodel_id = "m"\n', encoding="utf-8")
    with pytest.raises(config.ConfigError):
        config.load(bad, require_tasks=False)
