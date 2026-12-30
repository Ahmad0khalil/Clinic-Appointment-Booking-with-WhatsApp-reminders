import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import HomePage from "../src/app/page";

describe("application bootstrap", () => {
  it("renders the root application page", () => {
    const markup = renderToStaticMarkup(HomePage());

    expect(markup).toContain("<h1>Clinic Appointment Booking</h1>");
  });
});
