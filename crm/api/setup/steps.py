"""The first-run setup's steps: the one list the setup progress, Flow's tools and the frontend's
step contract test (frontend/tests/unit/flowSetupContract.test.js) read."""

from typing import Literal, NamedTuple


class SetupStep(NamedTuple):
	"""`kind` is the frontend step's kind (frontend/src/components/FlowSetup/steps): step, branch
	(opens when Channels picks it) or extra (offered on Ready). An `optional` step is never left to
	do. `telemetry` is guided Setup's name for it, so both funnels line up."""

	key: str
	kind: str
	optional: bool = False
	telemetry: str | None = None


STEPS = (
	SetupStep("sample_data", "step", optional=True),
	SetupStep("website", "step", telemetry="set_brand"),
	# the describe-first path's "How do you sell?" card; only a fresh run opens it
	SetupStep("describe", "step", optional=True),
	SetupStep("channels", "step"),
	SetupStep("email", "branch", telemetry="connect_email"),
	SetupStep("form", "branch", telemetry="bring_leads"),
	SetupStep("import", "branch", telemetry="bring_leads"),
	SetupStep("team", "step", telemetry="invite_team"),
	SetupStep("owners", "step", telemetry="lead_owners"),
	SetupStep("pipeline", "extra", optional=True, telemetry="deal_stages"),
	SetupStep("lead_statuses", "extra", optional=True),
	SetupStep("lead_sources", "extra", optional=True),
	SetupStep("lost_reasons", "extra", optional=True),
)

Step = Literal[tuple(step.key for step in STEPS)]
# the steps Flow fills: every piece but the sample data answer and the describe card
PieceStep = Literal[tuple(step.key for step in STEPS if step.key not in ("sample_data", "describe"))]
BRANCHES = tuple(step.key for step in STEPS if step.kind == "branch")
OPTIONAL_STEPS = tuple(step.key for step in STEPS if step.optional)
TELEMETRY_STEPS = {step.key: step.telemetry for step in STEPS if step.telemetry}
