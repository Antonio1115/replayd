import { Link } from "react-router-dom";
import { Disc3 } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <div className="grid justify-items-center gap-3 py-16 text-center">
      <Disc3 className="size-12 text-primary/60" />
      <h1 className="text-2xl font-extrabold tracking-tight">This page skipped</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        We couldn't find what you were looking for. The link may be old, or the page may have moved.
      </p>
      <div className="flex gap-2">
        <Button asChild>
          <Link to="/">Go home</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link to="/search">Search music</Link>
        </Button>
      </div>
    </div>
  );
}
