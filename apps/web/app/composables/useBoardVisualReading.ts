import { boardVisualText, type BoardVisualRole, type BoardVisual } from "@startodel/core";

// The native headings and a paginated text equivalent use the same UI language.
export function useBoardVisualReading() {
  const { locale, t } = useI18n();
  const headings = computed(() => ({
    total: t("boards.visual.total"),
    minimum: t("boards.visual.minimum"),
    maximum: t("boards.visual.maximum"),
    band: t("boards.visual.band"),
    marker: t("boards.visual.marker"),
    takeaway: t("boards.visual.takeaway"),
    caution: t("boards.visual.caution"),
    met: t("boards.visual.met"),
    unmet: t("boards.visual.unmet"),
    unknown: t("boards.visual.unknown"),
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
