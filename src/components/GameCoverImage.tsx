import { useState } from "react";
import { assetUrl } from "../lib/assets";

type Props = {
  path: string;
  updatedAt?: string;
  title: string;
  className?: string;
};

export default function GameCoverImage({ path, updatedAt, title, className = "" }: Props) {
  const [orientation, setOrientation] = useState<"vertical" | "horizontal" | null>(null);
  const [failed, setFailed] = useState(false);
  const src = assetUrl(path, updatedAt);

  return (
    <div className={`relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[#0A0A0A] ${className}`}>
      {failed || !path ? (
        <div className="cover-fallback">{title.slice(0, 1)}</div>
      ) : (
        <>
          {orientation === "horizontal" && (
            <img
              className="game-cover-backdrop"
              src={src}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              draggable={false}
            />
          )}
          <img
            className={orientation === "horizontal" ? "game-cover-foreground" : "game-cover-image h-full w-full object-cover object-center"}
            src={src}
            alt={title}
            loading="lazy"
            decoding="async"
            draggable={false}
            onLoad={event => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              setOrientation(naturalHeight >= naturalWidth ? "vertical" : "horizontal");
            }}
            onError={() => setFailed(true)}
          />
        </>
      )}
    </div>
  );
}
