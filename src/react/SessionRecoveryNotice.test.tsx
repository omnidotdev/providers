import { afterEach, describe, expect, it, mock } from "bun:test";

import { cleanup, fireEvent, render } from "@testing-library/react";

import { SessionRecoveryNotice } from "./SessionRecoveryNotice";

describe("SessionRecoveryNotice", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders nothing while the sign-in is fine", () => {
    const { container } = render(
      <SessionRecoveryNotice recovery="idle" onSignIn={() => {}} />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("shows a short wait while the sign-in is restored", () => {
    const { getByRole } = render(
      <SessionRecoveryNotice recovery="restoring" onSignIn={() => {}} />,
    );
    expect(getByRole("status").textContent).toBe("Signing you back in...");
  });

  it("offers to sign in again when the sign-in could not be restored", () => {
    const onSignIn = mock(() => {});
    const { getByRole } = render(
      <SessionRecoveryNotice
        recovery="failed"
        onSignIn={onSignIn}
        buttonClassName="btn"
      />,
    );

    const button = getByRole("button");
    expect(button.textContent).toBe("Sign in again");
    expect(button.className).toBe("btn");
    fireEvent.click(button);
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });
});
