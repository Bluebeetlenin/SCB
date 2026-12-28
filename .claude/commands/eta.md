---
description: Progress and time left for the main task, background commands and subagents
argument-hint: "[task name or question]"
---
A side question. Answer it, then carry on with whatever was running. Stop, restart and change nothing.

Question, if any: $ARGUMENTS

1. Main task: what you are doing now and what is left.
2. Background commands: for each one still running, read its output file for the latest line. Never start a second copy to find out.
3. Subagents and background tasks: check them with `TaskList` and `TaskGet`. Ask a running subagent with `SendMessage` only when its status does not answer the question, and do not wait for the reply.

One line per item: name, how far, time left. Base the time on real progress (steps done out of the total, or how long the same job took before). With nothing to base it on, say "unknown". If nothing is running, say so.
