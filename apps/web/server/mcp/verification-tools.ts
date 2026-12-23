import { z } from "zod";
import { id, exactlyOneOf, type Register, type UserData } from "./register";
import { verificationScheduler as jobs } from "./verification-jobs";
export function registerVerificationJobs(register: Register, data: UserData) {
  register(
    "start_track_verification",
    "Start background verification of the original runnable Code Blocks and Exercises in a Track you own. A live job is returned with deduplicated true. Read progress using get_track_verification. The snapshot includes waiting, which is set while the job pauses for the Runner and is otherwise null. Set recheck to ignore saved evidence.",
    z.strictObject({ trackId: id, recheck: z.boolean().optional() }),
    ({ trackId, recheck }) => jobs.start(data, trackId, recheck),
    { readOnlyHint: false, destructiveHint: false },
  );
  register(
    "get_track_verification",
    "Read one verification job by jobId or the latest by trackId, with progress, summary, waiting and runnerBudget. waiting is set while the job pauses for the Runner and is otherwise null. For new jobs, summary.waits reports closed pauses with count, observed durationMs and totals byReason. A partial duration ends at the last heartbeat after a crash. The original Owner sees null for a Track with no job.",
    z
      .strictObject({ jobId: id.optional(), trackId: id.optional() })
      .superRefine(exactlyOneOf("jobId", "trackId")),
    (args) => jobs.get(data, args),
    { readOnlyHint: true },
  );
  register(
    "cancel_track_verification",
    "Cancel your queued or running Track verification job. Already saved block results, Exercise results and completed Step checkpoints remain available on the next run. The returned snapshot has waiting null.",
    z.strictObject({ jobId: id }),
    ({ jobId }) => jobs.cancel(data, jobId),
    { readOnlyHint: false, destructiveHint: false },
  );
}
