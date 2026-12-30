import { describe, expect, it } from "bun:test";

import { suggestEmail } from "./suggestEmail";

describe("suggestEmail", () => {
  it.each([
    ["izy@gmail.con", "izy@gmail.com"],
    ["izy@gmail.cin", "izy@gmail.com"],
    ["izy@gmail.coml", "izy@gmail.com"],
    ["izy@gmail.co", "izy@gmail.com"],
    ["izy@gmai.com", "izy@gmail.com"],
    ["izy@gamil.com", "izy@gmail.com"],
    ["izy@gmsil.com", "izy@gmail.com"],
    ["izy@gnail.com", "izy@gmail.com"],
    ["izy@gmaill.com", "izy@gmail.com"],
    ["izy@gmial.con", "izy@gmail.com"],
    ["izy@icloid.com", "izy@icloud.com"],
    ["izy@hotmial.com", "izy@hotmail.com"],
    ["izy@yaho.com", "izy@yahoo.com"],
    ["izy@outlok.com", "izy@outlook.com"],
    ["izy@mystudio.con", "izy@mystudio.com"],
    [" Izy.B+tc@GMAIL.CON ", "Izy.B+tc@gmail.com"],
  ])("offers a fix for %s", (typed, meant) => {
    expect(suggestEmail(typed)).toBe(meant);
  });

  it.each([
    "izy@gmail.com",
    "izy@GMAIL.com",
    "izy@ymail.com",
    "izy@mail.com",
    "izy@email.com",
    "izy@cloud.com",
    "izy@gmx.com",
    "izy@gmx.de",
    "izy@hotmail.fr",
    "izy@hotmail.co.uk",
    "izy@yahoo.co.uk",
    "izy@live.com.au",
    "izy@studio.co",
    "izy@proton.me",
    "izy@school.edu",
    "izy@mail.school.edu",
    "",
    "izy",
    "izy@",
    "izy@gmail",
  ])("leaves %s alone", (typed) => {
    expect(suggestEmail(typed)).toBeNull();
  });
});
