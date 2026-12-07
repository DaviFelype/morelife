import { createElement } from "react";

declare const description: string;

export function Unsafe() {
  // ruleid: react-no-dangerous-html
  return <p className="description" dangerouslySetInnerHTML={{ __html: description }} />;
}

export function UnsafeElement() {
  // ruleid: react-no-dangerous-html
  return createElement("p", { dangerouslySetInnerHTML: { __html: description } });
}

export function Safe() {
  // ok: react-no-dangerous-html
  return <p className="description">{description}</p>;
}
