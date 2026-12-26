import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);

// jsdom has no Web Animations; the dialog waits for its exit animations through this method.
Element.prototype.getAnimations = () => [];

// jsdom has no layout engine or ResizeObserver; elements measured through it stay at their default size.
globalThis.ResizeObserver = class {
  observe = () => undefined;
  unobserve = () => undefined;
  disconnect = () => undefined;
};
