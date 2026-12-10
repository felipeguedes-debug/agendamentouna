import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AppError from "@/app/error";
import PracticeError from "@/app/(app)/conta/[practiceId]/error";
import { ErrorScreen } from "./error-screen";

// What a person sees when a page or an action fails on the server: Next's own page has no
// way back, and its text is in English. Ours says it in Portuguese, offers to try again and
// to go back, and gives the code that finds the error in the platform's log (D-101).

const failure = Object.assign(new Error("Invalid login: 535 maria@exemplo.test"), { digest: "1234567890" });
const render = (element: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(element);

describe("the error screen", () => {
  it("offers to try again and to go back", () => {
    const html = render(createElement(ErrorScreen, { error: failure, retry: () => undefined }));
    expect(html).toContain("Algo deu errado");
    expect(html).toContain("Tentar de novo");
    expect(html).toContain("Voltar");
    expect(html).toContain('href="/"');
  });

  it("shows the code of the error, never its message", () => {
    const html = render(createElement(ErrorScreen, { error: failure, retry: () => undefined }));
    expect(html).toContain("1234567890");
    expect(html).not.toContain("maria");
    expect(html).not.toContain("Invalid login");
  });

  it("works with something thrown that is not an Error", () => {
    const html = render(createElement(ErrorScreen, { error: "x", retry: () => undefined }));
    expect(html).toContain("Tentar de novo");
    expect(html).not.toContain("Código");
  });

  it("is the error page of the app and of the account, which keeps the menu", () => {
    for (const Page of [AppError, PracticeError]) {
      expect(render(createElement(Page, { error: failure, retry: () => undefined }))).toContain("Tentar de novo");
    }
  });
});
