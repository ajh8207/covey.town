/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 */
import { useEffect, useState } from 'react';
import PlayerController from '../../../classes/PlayerController';
import { centredMix, spatialMix } from '../../../classes/video/SpatialMix';
import useTownController from '../../../hooks/useTownController';
import { useVideoCall } from '../VideoCallContext';

/** The most cameras received at once: the closest players; a full meeting of ten fits */
export const MAX_VIDEO_TILES = 9;

/** How often each voice's volume and side follow the players' movement, in milliseconds */
const MIX_INTERVAL_MS = 100;

/**
 * Keeps the call's voices where their players stand: about ten times a second it gives every
 * player in hearing range a volume (louder when closer) and a side (left or right of this
 * player). During a meeting, and between players sharing an area such as a game table, every
 * voice is at full volume from the middle. It also tells the call whose camera to receive: the
 * closest MAX_VIDEO_TILES players.
 *
 * @param nearbyPlayers the players in hearing range (TownController.nearbyPlayers)
 * @returns the IDs of the players whose camera is received, for the video tiles
 */
export default function useSpatialAudio(nearbyPlayers: PlayerController[]): ReadonlySet<string> {
  const call = useVideoCall();
  const townController = useTownController();
  const [videoIDs, setVideoIDs] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let receivedKey: string | undefined;
    const update = () => {
      const listener = townController.ourPlayer.location;
      const meeting = townController.audioPolicy.meetingActive();
      const placed = nearbyPlayers.map(player => {
        const speaker = player.location;
        if (!listener || !speaker) {
          return { id: player.id, mix: centredMix, distance: 0 };
        }
        const distance = Math.hypot(speaker.x - listener.x, speaker.y - listener.y);
        const sharesArea = Boolean(
          listener.interactableID && listener.interactableID === speaker.interactableID,
        );
        const mix = meeting || sharesArea ? centredMix : spatialMix(listener, speaker);
        return { id: player.id, mix, distance };
      });
      const closest = [...placed]
        .sort((a, b) => a.distance - b.distance)
        .slice(0, MAX_VIDEO_TILES)
        .map(entry => entry.id);
      // only a change of who is received reaches the call and the tiles, not a change of order
      const key = [...closest].sort().join(',');
      if (key !== receivedKey) {
        receivedKey = key;
        call.setAudibleUsers(
          nearbyPlayers.map(player => player.id),
          closest,
        );
        setVideoIDs(new Set(closest));
      }
      placed.forEach(({ id, mix }) => call.setSpatialMix(id, mix));
    };
    update();
    const timer = setInterval(update, MIX_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [call, townController, nearbyPlayers]);

  return videoIDs;
}
