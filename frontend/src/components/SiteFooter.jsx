import { Link } from "react-router-dom";

/** Bottom of every page: the legal links, and credit to where the music data comes from. */
export default function SiteFooter() {
  return (
    <footer className="mx-auto w-full max-w-6xl px-4 pt-2 pb-6 text-xs text-muted-foreground sm:px-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-4">
        <span>
          Music data, artwork and previews from{" "}
          <a href="https://www.apple.com/apple-music/" target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
            Apple Music
          </a>
          . Listening data from{" "}
          <a href="https://www.last.fm" target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
            Last.fm
          </a>
          .
        </span>
        <nav className="ml-auto flex gap-4" aria-label="Legal">
          <Link to="/terms" className="hover:text-foreground hover:underline">
            Terms
          </Link>
          <Link to="/privacy" className="hover:text-foreground hover:underline">
            Privacy
          </Link>
        </nav>
      </div>
    </footer>
  );
}
