import { Link } from "react-router-dom";
import { ScrollText } from "lucide-react";

const UPDATED = "November 19, 2026";

function Section({ title, children }) {
  return (
    <section className="grid gap-2">
      <h2 className="text-lg font-bold tracking-tight">{title}</h2>
      <div className="grid gap-2 text-sm leading-relaxed text-muted-foreground [&_strong]:text-foreground">{children}</div>
    </section>
  );
}

/** Plain-language Terms of Service. Have it reviewed before a public launch. */
export default function TermsPage() {
  return (
    <article className="mx-auto grid w-full max-w-2xl gap-6 pb-8">
      <header className="grid gap-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
          <ScrollText className="size-6 text-primary" />
          Terms of Service
        </h1>
        <p className="text-sm text-muted-foreground">Last updated {UPDATED}</p>
        <p className="mt-2 text-sm">
          These terms are the rules for using Replayd. By creating an account you agree to them and to our{" "}
          <Link to="/privacy" className="font-medium text-primary hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </header>

      <Section title="Who can use Replayd">
        <p>
          You need to be <strong>at least 13 years old</strong> (or older, if your country requires it) to create an
          account. One person per account; keep your password to yourself, and tell us if you think someone else is
          using your account.
        </p>
      </Section>

      <Section title="Your content">
        <p>
          <strong>Your reviews, ratings, profile and lists stay yours.</strong> By posting them you let Replayd store
          and show them on the service, to the people your privacy settings allow, for as long as they're up. You can
          edit or delete them, or your whole account, at any time.
        </p>
        <p>Only post things you have the right to share.</p>
      </Section>

      <Section title="Be decent">
        <p>Don't use Replayd to:</p>
        <ul className="list-disc pl-5">
          <li>harass, threaten or bully anyone, or post hate speech;</li>
          <li>post spam, scams, sexual content or anything illegal;</li>
          <li>pretend to be someone else;</li>
          <li>scrape the site, break its security, or overload it with automated requests.</li>
        </ul>
        <p>
          You can <strong>report</strong> reviews and accounts from their "…" menu, and <strong>block</strong> people
          you don't want to hear from. Moderators may hide content or suspend accounts that break these rules, and
          every moderation action is logged.
        </p>
      </Section>

      <Section title="Music on Replayd">
        <p>
          Album and song details, artwork and 30-second previews come from <strong>Apple Music</strong> (iTunes Search
          API), and belong to their owners. Listening history shown from <strong>Last.fm</strong> belongs to you and
          Last.fm. Replayd doesn't sell or host music.
        </p>
      </Section>

      <Section title="The service">
        <p>
          We work to keep Replayd running and your data safe, but it's provided <strong>"as is"</strong>, without
          guarantees that it will always be available or error-free. To the extent the law allows, we aren't liable
          for indirect losses from using it. We may change or stop features; if we ever shut Replayd down, we'll give
          notice so you can download your data (Settings → Your account).
        </p>
      </Section>

      <Section title="Changes and contact">
        <p>
          If these terms change, we'll update the date above, and tell you in the app for anything significant.
          Questions? Contact the Replayd team through the project's GitHub repository.
        </p>
      </Section>
    </article>
  );
}
