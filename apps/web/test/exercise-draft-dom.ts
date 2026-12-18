// Vue's client renderer reads `document` when its module loads. Install a tiny
// DOM before that import so an Exercise draft can mount and run onMounted.

class DomNode {
  parentNode: DomNode | null = null;
  childNodes: DomNode[] = [];
  nodeValue: string | null = null;
  constructor(
    readonly nodeType: number,
    readonly nodeName = "",
  ) {}
  get nextSibling(): DomNode | null {
    if (!this.parentNode) return null;
    const index = this.parentNode.childNodes.indexOf(this);
    return this.parentNode.childNodes[index + 1] ?? null;
  }
  get textContent(): string {
    if (this.nodeType === 3 || this.nodeType === 8) return this.nodeValue ?? "";
    return this.childNodes.map((node) => node.textContent).join("");
  }
  set textContent(value: string) {
    this.childNodes = [];
    if (value) this.appendChild(new DomText(String(value)));
  }
  insertBefore(child: DomNode, anchor: DomNode | null) {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    const index = anchor ? this.childNodes.indexOf(anchor) : -1;
    if (index < 0) this.childNodes.push(child);
    else this.childNodes.splice(index, 0, child);
    return child;
  }
  appendChild(child: DomNode) {
    return this.insertBefore(child, null);
  }
  removeChild(child: DomNode) {
    const index = this.childNodes.indexOf(child);
    if (index >= 0) this.childNodes.splice(index, 1);
    child.parentNode = null;
    return child;
  }
  setAttribute() {}
  removeAttribute() {}
  getAttribute() {
    return null;
  }
  hasAttribute() {
    return false;
  }
}

class DomElement extends DomNode {
  constructor(name: string) {
    super(1, name);
  }
}

class DomText extends DomNode {
  constructor(text: string) {
    super(3, "#text");
    this.nodeValue = text;
  }
}

class DomComment extends DomNode {
  constructor(text: string) {
    super(8, "#comment");
    this.nodeValue = text;
  }
}

const dom = {
  createElement: (tag: string) => new DomElement(tag),
  createElementNS: (_namespace: string, tag: string) => new DomElement(tag),
  createTextNode: (text: string) => new DomText(text),
  createComment: (text: string) => new DomComment(text),
  querySelector: () => null,
};

if (typeof globalThis.document === "undefined") {
  Object.assign(globalThis, {
    Element: DomElement,
    Node: DomNode,
    Text: DomText,
    Comment: DomComment,
    SVGElement: class SVGElement extends DomElement {},
    HTMLElement: DomElement,
    document: dom,
    window: { document: dom },
  });
}
