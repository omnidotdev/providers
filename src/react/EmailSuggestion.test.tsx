import { afterEach, describe, expect, it, mock } from "bun:test";

import { cleanup, fireEvent, render } from "@testing-library/react";

import { EmailSuggestion } from "./EmailSuggestion";

describe("EmailSuggestion", () => {
  afterEach(() => {
    cleanup();
  });

  it("offers the fixed address and hands it back when tapped", async () => {
    const onUse = mock((_email: string) => {});
    const { findByRole, queryByRole } = render(
      <EmailSuggestion email="izy@gmail.con" onUse={onUse} />,
    );
    // Nothing until typing pauses
    expect(queryByRole("button")).toBeNull();

    const button = await findByRole("button", {}, { timeout: 3000 });
    expect(button.textContent).toBe("izy@gmail.com");
    expect(button.getAttribute("type")).toBe("button");
    fireEvent.click(button);
    expect(onUse).toHaveBeenCalledWith("izy@gmail.com");
  });

  it("disappears as soon as the address changes", async () => {
    const { findByRole, queryByRole, rerender } = render(
      <EmailSuggestion email="izy@gmail.con" onUse={() => {}} />,
    );
    await findByRole("button", {}, { timeout: 3000 });
    rerender(<EmailSuggestion email="izy@gmail.com" onUse={() => {}} />);
    expect(queryByRole("button")).toBeNull();
  });
});
