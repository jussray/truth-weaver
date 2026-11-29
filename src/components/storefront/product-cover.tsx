import { BookOpen } from "lucide-react";
import { useState } from "react";

type ProductImage = { url: string; altText: string | null };

export function ProductCover({
  title,
  image,
  eager = false,
}: {
  title: string;
  image: ProductImage | undefined;
  eager?: boolean;
}) {
  // A new asset gets its own error state; a failed image never leaves an empty tile.
  return <Cover key={image?.url ?? "text"} title={title} image={image} eager={eager} />;
}

function Cover({ title, image, eager }: { title: string; image: ProductImage | undefined; eager: boolean }) {
  const [failed, setFailed] = useState(false);
  if (image?.url && !failed) {
    return (
      <img
        src={image.url}
        alt={image.altText?.trim() || title}
        className="block h-full w-full object-cover"
        loading={eager ? "eager" : "lazy"}
        onError={() => setFailed(true)}
      />
    );
  }

  // This is a text cover made from the item's real title, not simulated product artwork.
  return (
    <div
      data-testid="product-text-cover"
      aria-hidden="true"
      className="flex h-full w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-forest-deep to-ink px-6 py-8 text-center"
    >
      <BookOpen className="h-7 w-7 text-gold" />
      <span className="text-[10px] font-bold uppercase tracking-[0.24em] text-gold-soft">Truth Weaver Counsel</span>
      <span className="max-w-sm break-words font-serif text-xl leading-snug text-parchment">{title}</span>
    </div>
  );
}
