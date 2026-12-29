/** The checklist itself. Everything else in this project reads from here. */

export type Section =
  "accounts" | "access" | "input" | "transport" | "privacy" | "payments" | "running" | "recovery";

/**
 * - `stop`: do not launch without it. One open item here means "not ready", whatever the rest says.
 * - `fix`: launch only if you have accepted the risk and set a date.
 * - `improve`: worth doing, but no reason to wait.
 */
export type Weight = "stop" | "fix" | "improve";
export type Trait = "accounts" | "payments" | "uploads" | "teams" | "personal";
export type CheckId =
  | "https-redirect"
  | "certificate"
  | "hsts"
  | "csp"
  | "nosniff"
  | "framing"
  | "referrer"
  | "cookies"
  | "disclosure"
  | "not-found"
  | "privacy-link"
  | "security-txt";

export interface Item {
  id: string;
  section: Section;
  /** Read aloud, like a cockpit checklist: a thing, then the state it must be in. */
  challenge: string;
  response: string;
  weight: Weight;
  why: string;
  /** Something a person can do in a few minutes that would show the answer is wrong. */
  prove: string;
  /** Only asked when the app has this trait. */
  when?: Trait;
  /** Scanner checks that say something about this item. */
  checks?: CheckId[];
  /**
   * Set when the checks see only part of the item. A failure still contradicts a "yes", but a pass is shown
   * as evidence and never turns the answer into "Tested". A link to a privacy notice doesn't make it true.
   */
  partly?: true;
  source?: string;
}

const owasp = (name: string) => `https://cheatsheetseries.owasp.org/cheatsheets/${name}_Cheat_Sheet.html`;

export const SECTIONS: Record<Section, string> = {
  accounts: "Accounts",
  access: "Access",
  input: "Input",
  transport: "Transport",
  privacy: "Privacy",
  payments: "Payments",
  running: "Running it",
  recovery: "Recovery",
};

export const TRAITS: Record<Trait, string> = {
  accounts: "People sign in",
  payments: "It takes payments",
  uploads: "People upload files",
  teams: "Customers share one system (teams, workspaces, tenants)",
  personal: "It stores personal data, even just an email address",
};

export const ITEMS: Item[] = [
  {
    id: "password-hash",
    section: "accounts",
    challenge: "Passwords",
    response: "Hashed with Argon2id, scrypt or bcrypt",
    weight: "stop",
    when: "accounts",
    why: "If the database leaks, plain or fast-hashed passwords can be read and tried on other sites.",
    prove:
      "Look at the password column for a test user. If a sign-in service holds the passwords for you, that counts.",
    source: owasp("Password_Storage"),
  },
  {
    id: "sign-in-limit",
    section: "accounts",
    challenge: "Repeated sign-in failures",
    response: "Slowed down or blocked",
    weight: "stop",
    when: "accounts",
    why: "Lists of leaked passwords are tried automatically, thousands at a time.",
    prove: "Enter a wrong password 20 times in a row. Something should stop you.",
    source: owasp("Authentication"),
  },
  {
    id: "reset-link",
    section: "accounts",
    challenge: "Password reset links",
    response: "Work once, expire, and don't reveal who has an account",
    weight: "stop",
    when: "accounts",
    why: "A reset link is as good as a password for whoever finds it in an old mailbox.",
    prove: "Use a link twice. Then ask for a reset with an unknown email and compare the two messages.",
    source: owasp("Forgot_Password"),
  },
  {
    id: "session-cookie",
    section: "accounts",
    challenge: "Session cookies",
    response: "Secure, HttpOnly and SameSite",
    weight: "stop",
    when: "accounts",
    why: "Without these, a script on the page or another site can use someone's session.",
    prove: "Sign in and open the browser's storage panel. The scan sees only cookies set before sign-in.",
    checks: ["cookies"],
    partly: true,
    source: owasp("Session_Management"),
  },
  {
    id: "sign-out",
    section: "accounts",
    challenge: "Signing out",
    response: "Ends the session on the server",
    weight: "fix",
    when: "accounts",
    why: "Deleting only the cookie leaves a copied session working.",
    prove: "Copy a request as cURL, sign out, and run it again. It should be refused.",
    source: owasp("Session_Management"),
  },
  {
    id: "second-factor",
    section: "accounts",
    challenge: "Your own admin and hosting accounts",
    response: "Protected by a second factor",
    weight: "stop",
    why: "Your hosting, domain and email accounts can undo every other item on this list.",
    prove: "Sign in to each one in a private window and see whether it asks.",
    source: owasp("Multifactor_Authentication"),
  },
  {
    id: "server-checks",
    section: "access",
    challenge: "Every private page and API call",
    response: "Checked on the server",
    weight: "stop",
    when: "accounts",
    why: "Hiding a button doesn't stop anyone from sending the request behind it.",
    prove: "Call three private API addresses with no cookie. Each should answer 401 or 403.",
    source: owasp("Authorization"),
  },
  {
    id: "other-ids",
    section: "access",
    challenge: "Someone else's record",
    response: "Refused, even with the right id",
    weight: "stop",
    when: "accounts",
    why: "Changing a number in an address is the first thing anyone tries, and one of the most common real leaks.",
    prove: "Make two accounts. Open an address from the first while signed in as the second.",
    source: owasp("Insecure_Direct_Object_Reference_Prevention"),
  },
  {
    id: "tenant-wall",
    section: "access",
    challenge: "Data of different customers",
    response: "Separated in one place, not in each query",
    weight: "stop",
    when: "teams",
    why: "A rule that has to be remembered in every query will be forgotten in one.",
    prove: "Find the code that adds the customer to a query. If there are many places, this isn't done.",
    source: owasp("Multi_Tenant_Security"),
  },
  {
    id: "secrets",
    section: "access",
    challenge: "Keys and passwords of the app",
    response: "Out of the code, its history and the browser",
    weight: "stop",
    why: "Anything ever pushed to a repository, or sent to the browser, should be treated as public.",
    prove: "Search the git history and the built JavaScript for the first few letters of each key.",
    source: owasp("Secrets_Management"),
  },
  {
    id: "sql",
    section: "input",
    challenge: "Database queries",
    response: "Built with parameters, never by joining text",
    weight: "stop",
    why: "One query that joins text can hand over the whole database.",
    prove: "Search the code for queries that contain ${ or a plus sign next to a variable.",
    source: owasp("SQL_Injection_Prevention"),
  },
  {
    id: "xss",
    section: "input",
    challenge: "Text from people",
    response: "Shown as text, never as HTML",
    weight: "stop",
    why: "A name like <script> would otherwise run in every visitor's browser.",
    prove: "Set your display name to <img src=x onerror=alert(1)> and look at every place it appears.",
    source: owasp("Cross_Site_Scripting_Prevention"),
  },
  {
    id: "csp",
    section: "input",
    challenge: "Content security policy",
    response: "Set, and strict about scripts",
    weight: "fix",
    why: "It limits the damage when a script does get into the page.",
    prove: "Run the scan, or look for the Content-Security-Policy header in the network panel.",
    checks: ["csp"],
    source: owasp("Content_Security_Policy"),
  },
  {
    id: "uploads",
    section: "input",
    challenge: "Uploaded files",
    response: "Limited in size and type, and served from another domain",
    weight: "stop",
    when: "uploads",
    why: "An HTML file served from your own domain can act as the person who opens it.",
    prove: "Upload an .html file renamed to .png, then open its address.",
    source: owasp("File_Upload"),
  },
  {
    id: "csrf",
    section: "input",
    challenge: "Changes sent from another site",
    response: "Refused",
    weight: "stop",
    when: "accounts",
    why: "Without this, a link in an email could change someone's settings while they are signed in.",
    prove:
      "Check that sessions use SameSite cookies, a token, or an Origin check, and that no GET request changes data.",
    source:
      "https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html",
  },
  {
    id: "limits",
    section: "input",
    challenge: "Expensive requests",
    response: "Limited in size and rate",
    weight: "fix",
    why: "One script can otherwise run up your bill or take the app down.",
    prove: "Send a 50 MB body, and call the slowest address 100 times in a minute.",
    source: owasp("Denial_of_Service"),
  },
  {
    id: "https",
    section: "transport",
    challenge: "Plain http addresses",
    response: "Redirected to https, with a valid certificate",
    weight: "stop",
    why: "On shared Wi-Fi, plain http lets others read and change what people see.",
    prove: "Run the scan, or open your address with http:// in front.",
    checks: ["https-redirect", "certificate"],
    source: owasp("Transport_Layer_Security"),
  },
  {
    id: "hsts",
    section: "transport",
    challenge: "Strict transport security",
    response: "On, for at least six months",
    weight: "fix",
    why: "It stops the browser from ever trying http again, which closes the gap before the redirect.",
    prove: "Run the scan, or look for the Strict-Transport-Security header.",
    checks: ["hsts"],
    source: owasp("HTTP_Headers"),
  },
  {
    id: "headers",
    section: "transport",
    challenge: "Browser protections",
    response: "Framing, type guessing and referrers under control",
    weight: "fix",
    why: "They stop your pages from being shown inside a fake site, and private addresses from leaking to other sites.",
    prove: "Run the scan.",
    checks: ["framing", "nosniff", "referrer"],
    source: owasp("HTTP_Headers"),
  },
  {
    id: "quiet-errors",
    section: "transport",
    challenge: "Error pages",
    response: "Friendly, with no stack trace or version numbers",
    weight: "fix",
    why: "A stack trace tells an attacker what to look up, and tells a customer nothing.",
    prove: "Open an address that doesn't exist, and send broken JSON to an API address.",
    checks: ["not-found", "disclosure"],
    partly: true,
    source: owasp("Error_Handling"),
  },
  {
    id: "privacy-page",
    section: "privacy",
    challenge: "Privacy notice",
    response: "Published, and true for this app",
    weight: "stop",
    when: "personal",
    why: "Most privacy laws ask for one, and so do app stores, ad networks and payment providers.",
    prove:
      "Compare it with the list of services that receive your data. The scan can only see that a link exists.",
    checks: ["privacy-link"],
    partly: true,
  },
  {
    id: "data-map",
    section: "privacy",
    challenge: "Services that receive personal data",
    response: "Listed, with a reason for each",
    weight: "fix",
    when: "personal",
    why: "Analytics, error tracking and email tools are easy to add and easy to forget.",
    prove: "Open the network panel, use the app for two minutes, and list every other domain.",
  },
  {
    id: "delete-data",
    section: "privacy",
    challenge: "Requests to see or delete data",
    response: "Possible, and tried once",
    weight: "fix",
    when: "personal",
    why: "People in many countries have this right, and the first request arrives without warning.",
    prove: "Delete a test account, then search the database for its email.",
  },
  {
    id: "tracking",
    section: "privacy",
    challenge: "Tracking that needs consent",
    response: "Off until the visitor agrees",
    weight: "fix",
    when: "personal",
    why: "A banner that appears after the tracker has loaded doesn't give anyone a choice.",
    prove: "Open the site in a private window and look at the cookies before you click anything.",
  },
  {
    id: "log-content",
    section: "privacy",
    challenge: "Logs",
    response: "Free of passwords, tokens and card numbers",
    weight: "stop",
    why: "Logs are copied to more places and read by more people than the database.",
    prove: "Sign in and pay once in a test, then search the logs for what you typed.",
    source: owasp("Logging"),
  },
  {
    id: "card-data",
    section: "payments",
    challenge: "Card details",
    response: "Go straight to the payment provider, never through your server",
    weight: "stop",
    when: "payments",
    why: "Touching card numbers brings a much heavier set of PCI DSS rules with it.",
    prove: "Pay with a test card and look at what your own server receives.",
    source: owasp("Third_Party_Payment_Gateway_Integration"),
  },
  {
    id: "payment-webhook",
    section: "payments",
    challenge: "Payment webhooks",
    response: "Signature checked, and safe to receive twice",
    weight: "stop",
    when: "payments",
    why: "Without the check, anyone who knows the address can mark an order as paid.",
    prove: "Send a made-up event to the address, then have the provider resend a real one.",
    source: owasp("Third_Party_Payment_Gateway_Integration"),
  },
  {
    id: "price-server",
    section: "payments",
    challenge: "Prices",
    response: "Decided on the server",
    weight: "stop",
    when: "payments",
    why: "A price sent by the browser can be edited by whoever is paying.",
    prove: "Change the amount in the request before it is sent. The charge should not change.",
    source: owasp("Third_Party_Payment_Gateway_Integration"),
  },
  {
    id: "failed-payment",
    section: "payments",
    challenge: "Failed, disputed and refunded payments",
    response: "Each tried once in test mode",
    weight: "fix",
    when: "payments",
    why: "The happy path gets tested by every customer. These don't get tested until they cost you money.",
    prove: "Use the provider's test cards for a decline and a dispute, and watch what the customer sees.",
  },
  {
    id: "alerts",
    section: "running",
    challenge: "The app going down",
    response: "Tells you before a customer does",
    weight: "stop",
    why: "An outage nobody notices lasts until morning.",
    prove: "Stop the app for two minutes and wait for the message.",
  },
  {
    id: "errors-seen",
    section: "running",
    challenge: "Errors in the browser and on the server",
    response: "Collected where someone looks",
    weight: "fix",
    why: "Most people who hit an error leave without telling you.",
    prove: "Throw an error on purpose in both places and find it.",
  },
  {
    id: "updates",
    section: "running",
    challenge: "Known holes in dependencies",
    response: "Checked automatically",
    weight: "fix",
    why: "New holes are published every week for code you already shipped.",
    prove: "Run npm audit or your language's equivalent, and check that something runs it without you.",
    source: owasp("Vulnerable_Dependency_Management"),
  },
  {
    id: "security-contact",
    section: "running",
    challenge: "People who find a security hole",
    response: "Can tell you, through /.well-known/security.txt",
    weight: "improve",
    why: "Someone who can't find a contact may post it in public instead.",
    prove: "Run the scan, or open /.well-known/security.txt.",
    checks: ["security-txt"],
    source: "https://www.rfc-editor.org/rfc/rfc9116",
  },
  {
    id: "staging",
    section: "running",
    challenge: "Changes",
    response: "Tried somewhere else before they reach customers",
    weight: "fix",
    why: "The settings that differ between your computer and the server are the ones that break.",
    prove: "Name the last bug you caught there.",
  },
  {
    id: "backup",
    section: "recovery",
    challenge: "Backups",
    response: "Automatic, and stored away from the server",
    weight: "stop",
    why: "A backup on the same server or the same account disappears with it.",
    prove: "Find the newest one, check its date, and check which account owns it.",
  },
  {
    id: "restore",
    section: "recovery",
    challenge: "Restoring a backup",
    response: "Done once, and timed",
    weight: "stop",
    why: "Until you have restored it, you have a file, not a backup.",
    prove: "Restore last night's backup to an empty database and open the app on it.",
  },
  {
    id: "rollback",
    section: "recovery",
    challenge: "A bad release",
    response: "Can be undone in minutes",
    weight: "fix",
    why: "Fixing forward under pressure is how one bug becomes two.",
    prove: "Go back to the previous version now, while nothing is wrong. Think about database changes too.",
  },
  {
    id: "breach-plan",
    section: "recovery",
    challenge: "A data breach",
    response: "Has a written first hour",
    weight: "fix",
    when: "personal",
    why: "Under the GDPR a serious breach must be reported within 72 hours. That goes quickly when nobody knows who decides.",
    prove: "Write down who is called, how keys are changed, and where the regulator's form is.",
  },
];
