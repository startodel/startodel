# Optional feedback about an MCP Tool

Use `report_friction` only if the connected server lists it and a real obstacle materially interrupted a task. Continue normally if it is absent, fails, or has no matching choice. Do not reconnect for feedback, repeat a report, ask a routine questionnaire or require feedback to complete a task.

Pick the affected Tool from this connection and one observed effect. Use the retry range only for requests you actually repeated. You can give the short section name from `read_guide`. Choose the closest category only if you can identify the problem.

- A guide response buried the next action under unrelated advice. If you worked around it, select `get_guide`, `guide_too_broad`, `worked_around`.
- A literal Term check required two retries after a change of grammatical case. Select `check_track`, `literal_term_match`, `retried_2_to_3`.
- The listed Tool omitted the view you needed. Select that Tool and `missing_projection`. Use `blocked` only if you could not proceed.

Send only the choices in the schema. Never include content, identifiers, requests, responses, error messages or private reasoning. A confirmation of `saved: true` means the server counted one report for this account. A missing confirmation can mean the result is uncertain. Move on without resubmitting.
