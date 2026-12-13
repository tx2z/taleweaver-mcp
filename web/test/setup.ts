import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach } from "vitest"

afterEach(cleanup)

// jsdom has no Web Animations; the dialog waits for its exit animations through this method.
Element.prototype.getAnimations = () => []
