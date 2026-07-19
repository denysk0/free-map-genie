import { SerializedFile } from "./file";

import type { UserData } from "../format";

export class SaveWriter {
  private writeGame(data: UserData) {
    return {
      locations: Object.keys(data.locations).map((loc) => Number(loc)),
      trackedCategoryIds: data.trackedCategoryIds,
      presets: data.presets,
      presetOrdering: data.presetOrdering,
      notes: data.notes,
    };
  }

  private writeGames(games: Record<number, UserData>) {
    return Object.fromEntries(
      Object.entries(games).map(([gameId, data]) => [
        gameId,
        this.writeGame(data),
      ])
    );
  }

  public write(userId: number, games: Record<number, UserData>) {
    const createdAt = new Date().toISOString();
    const fileTime = createdAt.replaceAll(":", "-");

    return new SerializedFile(
      `fmg_user_${userId}_v3_${fileTime}.json`,
      JSON.stringify({
        version: 3,
        userId,
        createdAt,
        games: this.writeGames(games),
      })
    );
  }

  public async download(file: SerializedFile) {
    const blob = new Blob([file.content], { type: "application/json" });
    const sharedFile = new File([blob], file.filename, {
      type: "application/json",
    });
    const shareData = { files: [sharedFile], title: file.filename };

    if (navigator.canShare?.(shareData) && navigator.share) {
      try {
        await navigator.share(shareData);
        return "share" as const;
      } catch (error) {
        if ((error as Error)?.name === "AbortError") return "cancelled" as const;
        logger.debug("File sharing failed.", error);
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.filename;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    return "download" as const;
  }
}
