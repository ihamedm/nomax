import { Navigate } from "react-router-dom";

import { Spinner } from "@/components/ui/button";
import { useApi } from "@/lib/query";

/** Resolves `/?p=110` share links to the post's canonical page. */
export function ShortPostRedirect({ id }: { id: string }) {
  const valid = /^\d+$/.test(id);
  const { data, error } = useApi<{ slug: string }>(
    ["post", "short", id],
    `/posts/short/${id}`,
    { enabled: valid },
  );

  if (data) return <Navigate to={`/explore/${data.slug}`} replace />;
  // Unknown or deleted posts fall back to the feed instead of a dead end.
  if (!valid || error) return <Navigate to="/explore" replace />;
  return (
    <div className="flex min-h-[50dvh] items-center justify-center text-brand-600">
      <Spinner />
    </div>
  );
}
