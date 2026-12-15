# Python examples for CPython 3.15.3

## Trace a list comprehension

This runnable Python Code Block shows which endpoint `range` leaves out.

```json
{
  "type": "code",
  "language": "python",
  "runnable": true,
  "mode": "predict-output",
  "runtime": "python-3.15",
  "code": "squares = [n * n for n in range(4)]\nprint(squares)",
  "prediction": "Which square appears last?",
  "expectedOutput": "[0, 1, 4, 9]\n",
  "notes": [
    { "line": 1, "text": "`range(4)` stops before 4, so the last multiplication is `3 * 3`." },
    { "line": 2, "text": "`print` displays the four squares in order." }
  ]
}
```

## Track Exercise with stdin

Pass this `body` to `create_track_exercise` with the saved Lesson id in `unlockedBy`. The visible Check `test_increment` matches the method in `test_main.py`. The test passes text to `main.py` in a subprocess and compares complete stdout, including the final newline. The starter echoes `2`. The solution prints `3`. Use `validate_exercise` to verify both outcomes and the Statement example.

```json
{
  "type": "exercise",
  "kind": "fix",
  "title": "Increment the input",
  "introduction": "Practice converting input text to an integer before adding one.",
  "statement": {
    "goal": "Print the next integer.",
    "requirements": ["Read one integer from stdin.", "Print the result on its own line."],
    "examples": [
      {
        "input": "2\n",
        "output": "3\n"
      }
    ],
    "constraints": [],
    "estimatedMinutes": 5
  },
  "difficulty": "easy",
  "capstone": false,
  "runtime": "python-3.15",
  "command": "test",
  "files": [
    {
      "path": "main.py",
      "role": "starter",
      "content": "print(input())"
    },
    {
      "path": "test_main.py",
      "role": "test",
      "content": "import subprocess\nimport sys\nimport unittest\n\nclass Increment(unittest.TestCase):\n    def test_increment(self):\n        output = subprocess.check_output([sys.executable, \"main.py\"], input=\"2\\n\", text=True)\n        self.assertEqual(output, \"3\\n\")\n"
    },
    {
      "path": "answer.py",
      "role": "solution",
      "content": "print(int(input()) + 1)"
    }
  ],
  "checks": [
    {
      "id": "test_increment",
      "visibility": "visible",
      "title": "Two becomes three",
      "onFail": "Check the type returned by input() before adding one."
    }
  ],
  "hints": [
    {
      "tier": "nudge",
      "text": "What type does `input()` return?"
    }
  ],
  "explanation": "`input()` returns text. Convert it with `int` so adding one gives the next integer. `print` adds the final newline."
}
```
