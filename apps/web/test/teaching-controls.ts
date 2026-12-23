// Small English adaptations of the sealed pilot. These are scripted witnesses
// for the MCP contract, not model runs or a measurement of learning.
export const controls = [
  {
    topic: "dispatch",
    objective: "Bound when a ready callback can start",
    example:
      "An asynchronous file read returns control while waiting. A ready handler may run on the free thread.",
    weak: "A calculation and callback run at different moments on one thread.",
    strong:
      "An ordinary callback cannot interrupt a synchronous call on the same thread before it returns.",
    stem: "An ordinary synchronous loop enters at 0 and returns at 210 ms without voluntarily suspending or calling a handler. A callback is ready on that thread at 30. Could it run before return? What if a read started instead and returned control at 1?",
    alternative: "A serial host could suspend the loop at 55, run the handler, then resume.",
    gap: "Serial execution alone leaves suspension possible.",
    answer:
      "The loop rules out dispatch before 210. The read permits it from 30 without guaranteeing a time.",
    variant:
      "One run initiates a read and returns at 1 ms. Another computes synchronously and returns at 210 ms. Is dispatch at 226 compatible with both runs when a handler becomes ready at 225?",
    transfer:
      "Yes. Neither call is still running at 226, and readiness does not force immediate dispatch.",
  },
  {
    topic: "dispatch",
    objective: "Separate capacity delay from observed file latency",
    example:
      "Submission to callback includes waiting for a slot, service and delivery. A job that needs a busy pool must wait for a free slot.",
    weak: "Some file steps may use this pool. Files often slow down alongside password jobs.",
    strong:
      "In this model every ordinary file step needs one slot in the same pool as password jobs.",
    stem: "The pool has exactly three slots. From 0, password jobs occupy all of them until 48, 84 and 120 ms respectively. An ordinary file step is submitted at 16. Its callback starts at 72. Bound submission-to-start time and name a measurement that would settle it.",
    alternative: "Worker starts at 50 and 60 are both consistent with delivery at 72.",
    gap: "If shared, the bounds are 32 to 56 ms. An independent facility could start at 18. Membership remains conditional.",
    answer:
      "The first release forces at least 48 − 16 = 32 ms. All stages fit in 56 ms. Timestamp worker entry to isolate waiting.",
    variant:
      "A pool has three slots. Two password jobs occupy one each from 0 until 48 and 84 ms, with the third slot free. What wait does capacity force on an ordinary file submitted at 16 ms?",
    transfer: "Zero. A free slot permits starting at 16 but cannot guarantee immediate dispatch.",
  },
  {
    topic: "dispatch",
    objective: "Distinguish loop activity from delay",
    example:
      "ELU is the active fraction of the window. Delay p99 describes sampled loop delays. Neither identifies a particular job.",
    weak: "In 500 ms a computation kept the loop active for 400 ms and consumed 400 ms of CPU.",
    strong:
      "Time outside the system call that waits for events counts as active. A synchronous wait in another call can therefore count as active even when it consumes almost no CPU.",
    stem: "Could ELU of 0.92 over 2500 ms coexist with 35 ms of process CPU? Explain a mechanism.",
    alternative:
      "The two durations can match while computing. One example cannot establish equality in general.",
    gap: "The accounting of a synchronous off-CPU wait is missing.",
    answer:
      "Yes. A synchronous wait can occupy much of the 2300 active ms while consuming little CPU.",
    variant:
      "A synchronous wait outside the system event wait ends after 80 ms with only 1 ms CPU. The remaining 20 ms of this window are idle. Estimate ELU.",
    transfer: "The wait counts as active, so ELU is 80/100 or 0.8.",
  },
  {
    topic: "workers",
    objective: "Finalize a Worker job exactly once",
    example:
      "A job needs a number from the Worker to succeed. Guard completion across message, error and exit. Zero is a valid result.",
    weak: "After the entire experiment, report any job left without a result.",
    strong:
      "The parent receives sent messages before exit. Exit is the final Worker event, even with code zero.",
    stem: "A parent has seen only exit with code zero. Can it immediately fail for missing data? What if message 0 came first?",
    alternative: "If delivery could lag exit, closing at exit could lose a valid message.",
    gap: "The promise to finish once does not establish finality at exit.",
    answer:
      "Exit rules out a later message. Fail the silent job. A prior numeric zero already completed the other job successfully.",
    variant:
      "An error is followed by exit 1. A separate job exits 1 with no earlier events. When can the parent finish each?",
    transfer:
      "Fail once on error and ignore its exit. On the other job exit is final, so fail there.",
  },
  {
    topic: "workers",
    objective: "Keep usable bytes after a MessageChannel delivery",
    example:
      "A MessageChannel has two connected ports. Try omitting the second argument (the transfer list) and compare sender and receiver after delivery.",
    weak: "In one run the sender length drops to zero. In another it stays 16. The receiver has 16 bytes in both.",
    strong:
      "With the transfer list the sender loses the bytes and sees length zero. Omitting it makes an independent copy. Receiver edits leave the source unchanged.",
    stem: "A 24-byte buffer ends in 60. The receiver changes that byte to 85. Can the sender resend the original with and without a transfer list?",
    alternative: "Equal lengths alone allow shared data as well as a copy.",
    gap: "The observations omit which call detaches the sender and whether edits propagate.",
    answer:
      "With the list the sender is detached. Without it the sender can resend 24 bytes ending in 60 because the receiver edited a copy.",
    variant:
      "The receiver needs 85 in the last byte while the sender needs the original 60. What observation after delivery distinguishes a copy from a shared store?",
    transfer:
      "Change the receiver byte to 85 and read the sender byte. An independent copy leaves 60 at the sender.",
  },
];

export const experiment = {
  type: "code",
  id: "ports",
  title: "ports.mjs",
  language: "js",
  runtime: "node-26",
  runnable: true,
  mode: "edit-code",
  code: `import { MessageChannel } from "node:worker_threads";
const { port1, port2 } = new MessageChannel();
const bytes = new ArrayBuffer(16);
port2.once("message", received => {
  new Uint8Array(received)[0] = 7;
  console.log(received.byteLength, bytes.byteLength);
});
port1.postMessage(bytes, [bytes]);`,
  expectedOutput: "16 0\n",
};
