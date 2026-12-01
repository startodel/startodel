import { afterEach, expect, test, vi } from "vite-plus/test";
import nodemailer from "nodemailer";
import { mailTransportMode, sendMail, smtpHeloName } from "../server/lib/mail-transport";

vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn() } }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

test.each([
  ["production", "", "", "unavailable"],
  ["production", "", "capture", "capture"],
  ["production", "smtp.example.test", "capture", "capture"],
  ["test", "smtp.example.test", "", "capture"],
  ["development", "smtp.example.test", "", "capture"],
])("mail transport in %s with host %j and override %j is %s", (mode, host, override, expected) => {
  vi.stubEnv("NODE_ENV", mode);
  vi.stubEnv("SMTP_HOST", host);
  vi.stubEnv("MAIL_TRANSPORT", override);
  expect(mailTransportMode()).toBe(expected);
});

const message = {
  to: "learner@example.test",
  subject: "Example",
  text: "Hello",
  html: "<p>Hello</p>",
};

function useProductionSmtp(from: string, helo?: string) {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("MAIL_TRANSPORT", undefined);
  vi.stubEnv("SMTP_HOST", "smtp.example.test");
  vi.stubEnv("SMTP_PORT", "465");
  vi.stubEnv("SMTP_SECURE", "true");
  vi.stubEnv("MAIL_FROM", from);
  vi.stubEnv("SMTP_HELO_NAME", helo);
  const send = vi.fn().mockResolvedValue({});
  vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail: send } as unknown as ReturnType<
    typeof nodemailer.createTransport
  >);
  return send;
}

test("a configured production server selects SMTP and sends through that transport", async () => {
  const send = useProductionSmtp("Startodel <sender@example.test>");
  expect(mailTransportMode()).toBe("smtp");
  await sendMail(message);
  expect(nodemailer.createTransport).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      host: "smtp.example.test",
      port: 465,
      secure: true,
      name: "example.test",
      socketTimeout: 10000,
    }),
  );
  expect(send).toHaveBeenCalledExactlyOnceWith({
    ...message,
    from: "Startodel <sender@example.test>",
  });
});

test("SMTP_HELO_NAME overrides the domain derived from MAIL_FROM", async () => {
  useProductionSmtp("no-reply@startodel.com", "mail.startodel.com");
  await sendMail(message);
  expect(nodemailer.createTransport).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ name: "mail.startodel.com" }),
  );
});

test("an underivable sender omits the client name so Nodemailer keeps its default", async () => {
  useProductionSmtp("not-an-address");
  await sendMail(message);
  const options = vi.mocked(nodemailer.createTransport).mock.calls[0]?.[0];
  expect(options).toBeDefined();
  expect(options).not.toHaveProperty("name");
});

test("the capturing transport does not announce an SMTP client name", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("SMTP_HELO_NAME", "startodel.com");
  vi.stubEnv("MAIL_FROM", "no-reply@startodel.com");
  const send = vi.fn().mockResolvedValue({});
  vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail: send } as unknown as ReturnType<
    typeof nodemailer.createTransport
  >);
  await sendMail(message);
  expect(nodemailer.createTransport).toHaveBeenCalledExactlyOnceWith({ jsonTransport: true });
  expect(send).toHaveBeenCalledExactlyOnceWith({
    ...message,
    from: "no-reply@startodel.com",
  });
});

test.each([
  ["explicit name", "mail.example", "no-reply@startodel.com", "mail.example"],
  ["trimmed explicit name", "  mail.example  ", "ignored@other.test", "mail.example"],
  ["malformed explicit name", "bad name", "no-reply@startodel.com", "startodel.com"],
  ["invalid override and sender", "bad_name", "invalid", undefined],
  ["mixed case override", "MAIL.Example.", "ignored@other.test", "mail.example"],
  ["blank explicit name", "", "no-reply@startodel.com", "startodel.com"],
  ["whitespace explicit name", "   ", "no-reply@startodel.com", "startodel.com"],
  ["bare sender", undefined, "no-reply@startodel.com", "startodel.com"],
  ["angle-addr sender", undefined, "Startodel <sender@example.test>", "example.test"],
  ["lowercased domain", undefined, "sender@Example.TEST", "example.test"],
  ["trailing dot", undefined, "no-reply@startodel.com.", "startodel.com"],
  ["quoted display name", undefined, '"Odd <Name>" <no-reply@startodel.com>', "startodel.com"],
  ["single-label domain", undefined, "no-reply@localhost", "localhost"],
  ["missing sender", undefined, undefined, undefined],
  ["sender without a domain", undefined, "not-an-address", undefined],
  ["bracketed address literal", undefined, "user@[127.0.0.1]", undefined],
  ["dotted IPv4 domain", undefined, "user@127.0.0.1", undefined],
])("smtp helo name (%s)", (_label, helo, from, expected) => {
  expect(smtpHeloName(helo, from)).toBe(expected);
});
