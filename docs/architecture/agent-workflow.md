# Multi-Agent Workflow

1. **Manager** decomposes the objective into agent subtasks.
2. **Researcher** establishes verified facts, assumptions, constraints, and risks.
3. **Planner** creates a phased implementation roadmap.
4. **Developer** authors architecture, database schemas, API specs, and code artifacts.
5. **Critic** audits quality & security; triggers up to `MAX_REVISION_ATTEMPTS` bounded revisions before **Manager** consolidates the final report.
