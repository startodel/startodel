import { FlagKind, type FlagInput, type FlagStatus } from "@startodel/core";
import type { IconName } from "./icons";

export interface PersonalFlag {
  id: string;
  blockId: string | null;
  kind: FlagKind;
  comment: string;
}
export interface LessonFeedback {
  flags: PersonalFlag[];
  save: (input: FlagInput) => Promise<void>;
  withdraw: (id: string) => Promise<void>;
}

export interface InboxFlag extends PersonalFlag {
  trackId: string;
  trackTitle: string;
  trackSlug: string;
  topicId: string;
  topicTitle: string;
  lessonId: string;
  lessonTitle: string;
  excerpt: string | null;
  login: string;
  fromFork: boolean;
  status: FlagStatus;
  createdAt: string;
}

export const flagKindIcon: Record<FlagKind, IconName> = {
  unclear: "unclear",
  error: "alert",
  "too-hard": "lesson",
  outdated: "clock",
};
export function useFlagKinds() {
  const { t } = useI18n();
  const labels = computed(() => ({
    unclear: t("comments.unclear"),
    error: t("comments.error"),
    "too-hard": t("comments.tooHard"),
    outdated: t("comments.outdated"),
  }));
  return {
    labels,
    options: computed(() =>
      FlagKind.options.map((value) => ({ value, label: labels.value[value] })),
    ),
  };
}
