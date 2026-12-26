import { boardVisualText, type BoardCompareRole, type BoardVisual } from "@startodel/core";

// The native headings and a paginated text equivalent use the same UI language.
export function useBoardVisualReading() {
  const { locale, t } = useI18n();
  const headings = computed(() => ({
    before: t("boards.contrast.before"),
    after: t("boards.contrast.after"),
    benefit: t("boards.contrast.benefit"),
    limitation: t("boards.contrast.limitation"),
  }));
  const role = (key: BoardCompareRole) => headings.value[key];
  const readVisual = (block: BoardVisual) => boardVisualText(block, locale.value, role);
  return { locale, role, readVisual };
}
