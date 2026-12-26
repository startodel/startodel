import { boardVisualText, type BoardVisualRole, type BoardVisual } from "@startodel/core";

// The native headings and a paginated text equivalent use the same UI language.
export function useBoardVisualReading() {
  const { locale, t } = useI18n();
  const headings = computed(() => ({
    ordinal: t("boards.diagram.ordinal"),
    input: t("boards.diagram.input"),
    change: t("boards.diagram.change"),
    output: t("boards.diagram.output"),
    group: t("boards.diagram.group"),
    parent: t("boards.diagram.parent"),
    children: t("boards.diagram.children"),
    before: t("boards.contrast.before"),
    after: t("boards.contrast.after"),
    benefit: t("boards.contrast.benefit"),
    limitation: t("boards.contrast.limitation"),
  }));
  const role = (key: BoardVisualRole) => headings.value[key];
  const readVisual = (block: BoardVisual) => boardVisualText(block, locale.value, role);
  return { locale, role, readVisual };
}
