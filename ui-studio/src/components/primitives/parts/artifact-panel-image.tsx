"use client";

import React from "react";
import { Download } from "lucide-react";
import type { OrrenArtifactDetail } from "../../../types";

export function ArtifactImageView({
  artifact,
  imageObjectUrl,
}: {
  artifact: OrrenArtifactDetail;
  imageObjectUrl: string | null;
}) {
  return (
    <div className="orren-artifact-image-view">
      {imageObjectUrl ? (
        <img
          src={imageObjectUrl}
          alt={artifact.title}
          className="orren-artifact-image-full"
        />
      ) : (
        <div className="orren-artifact-empty">Loading image…</div>
      )}
      <div className="orren-artifact-image-meta">
        {artifact.imagePrompt && (
          <p className="orren-artifact-image-prompt">{artifact.imagePrompt}</p>
        )}
        <div className="orren-artifact-image-specs">
          {artifact.width && artifact.height && (
            <span>
              {artifact.width}×{artifact.height}
            </span>
          )}
          {artifact.imageModel && <span>{artifact.imageModel}</span>}
          {imageObjectUrl && (
            <a
              href={imageObjectUrl}
              download={`${artifact.title}.png`}
              className="orren-subtle-btn"
            >
              <Download size={12} />
              <span>Download</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
