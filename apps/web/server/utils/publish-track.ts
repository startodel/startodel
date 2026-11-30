import { trackPublishBlockedMessage, type TrackCheckIssue } from "@startodel/core";

type TrackReader = {
  getTrack(id: string): Promise<{ public: boolean } | undefined>;
  checkTrack(id: string): Promise<{ ok: boolean; issues: TrackCheckIssue[] } | undefined>;
};

/** Errors that block a private Track from becoming public. An already public Track is left alone. */
export async function publishingErrors(data: TrackReader, trackId: string) {
  const track = await data.getTrack(trackId);
  if (!track || track.public) return;
  const report = await data.checkTrack(trackId);
  if (!report || report.ok) return;
  const errors = report.issues.filter((issue) => issue.severity === "error");
  return {
    message: trackPublishBlockedMessage(errors),
    issues: errors.map((issue) => issue.message),
  };
}
