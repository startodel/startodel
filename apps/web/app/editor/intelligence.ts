import { autocompletion, type CompletionSource } from "@codemirror/autocomplete";
import { linter, lintGutter } from "@codemirror/lint";
import { Compartment } from "@codemirror/state";
import {
  activateHover,
  EditorView,
  hoverTooltip,
  keymap,
  tooltips,
  ViewPlugin,
} from "@codemirror/view";
import { LAYER_ID } from "../composables/useLayer";
import { openProject } from "./client";
import "./intelligence.css";

export interface Definition {
  path: string;
  position: number;
}

export function intelligence(
  path: string,
  files: Record<string, string>,
  label: string,
  open: (target: Definition) => void,
) {
  const slot = new Compartment();
  function activate(_event: Event, view: EditorView) {
    const project = openProject(path, files);
    // A modal only accepts focus and pointer events inside its own layer.
    const dialog = view.dom.closest<HTMLElement>('[role="dialog"]');
    view.dispatch({ effects: slot.reconfigure(features(project, path, label, open, dialog)) });
  }
  return [
    // Reserve the gutter so the word under the pointer stays put on first hover.
    lintGutter(),
    slot.of(
      EditorView.domEventObservers({
        focus: activate,
        pointerenter: activate,
        pointerdown: activate,
        touchstart: activate,
      }),
    ),
  ];
}

function features(
  project: ReturnType<typeof openProject>,
  path: string,
  label: string,
  open: (target: Definition) => void,
  dialog: HTMLElement | null,
) {
  function jump(view: EditorView, target: Definition) {
    if (target.path !== path) return open(target);
    view.dispatch({ selection: { anchor: target.position }, scrollIntoView: true });
    view.focus();
  }

  const hover = hoverTooltip(
    async (view, position, side) => {
      const info = await project.query("inspect", view.state.doc.toString(), position);
      if (!info || (position === info.from && side < 0) || (position === info.to && side > 0))
        return null;
      return {
        pos: info.from,
        end: info.to,
        above: true,
        create() {
          const dom = document.createElement("div");
          dom.className = "s-editor-info";
          const signature = document.createElement("strong");
          signature.textContent = info.signature;
          dom.append(signature);
          const target = info.definition;
          if (target) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = label;
            button.onclick = () => jump(view, target);
            dom.append(button);
          }
          if (info.documentation) {
            const docs = document.createElement("p");
            docs.textContent = info.documentation;
            dom.append(docs);
          }
          return { dom };
        },
      };
    },
    { hideOnChange: true },
  );

  const complete: CompletionSource = async (context) => {
    const word = context.matchBefore(/[\w$]+/);
    if (!word && !context.explicit && !context.matchBefore(/\.$/)) return null;
    const options = await project.query("complete", context.state.doc.toString(), context.pos);
    return options?.length
      ? { from: word?.from ?? context.pos, options, validFor: /^[\w$]*$/ }
      : null;
  };

  return [
    ViewPlugin.define(() => project),
    linter(async (view) => (await project.query("diagnostics", view.state.doc.toString())) ?? [], {
      delay: 400,
    }),
    autocompletion({ override: [complete] }),
    tooltips({
      // Keep absolute tooltips (including iOS) out of clipped editor containers.
      parent: dialog ?? document.getElementById(LAYER_ID) ?? undefined,
      tooltipSpace() {
        const screen = window.visualViewport;
        const top = screen?.offsetTop ?? 0;
        const left = screen?.offsetLeft ?? 0;
        return {
          top,
          left: Math.max(left, dialog?.getBoundingClientRect().left ?? 0) + 8,
          right: left + (screen?.width ?? innerWidth) - 8,
          bottom: top + (screen?.height ?? innerHeight),
        };
      },
    }),
    hover,
    EditorView.domEventObservers({
      click(event, view) {
        if (event.pointerType === "touch") {
          // The browser commits the touch selection after the click.
          requestAnimationFrame(() => {
            if (!view.dom.isConnected) return;
            const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
            if (pos !== null)
              activateHover(view, pos, 1, { until: (tr) => tr.docChanged || !!tr.selection });
          });
        }
      },
    }),
    keymap.of([
      {
        key: "F12",
        run(view) {
          const { doc, selection } = view.state;
          void project.query("inspect", doc.toString(), selection.main.head).then((info) => {
            if (info?.definition && view.dom.isConnected && doc === view.state.doc)
              jump(view, info.definition);
          });
          return true;
        },
      },
    ]),
  ];
}
