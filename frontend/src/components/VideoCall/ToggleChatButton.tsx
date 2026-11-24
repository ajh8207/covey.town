// Started from Twilio's React starter app (see VideoFrontend/LICENSE). AI assistance: moved here
// and redrawn as an art kit pill with Claude Code, prompted by Kush; see the PR discussion.
import { Box, Button, keyframes } from '@chakra-ui/react';
import ChatBubbleIcon from '@material-ui/icons/ChatBubbleOutline';
import React, { useEffect, useState } from 'react';
import { kitButtonProps, kitColours } from '../Town/interactables/ImpostorArcade/GraveyardKit';
import useChatContext from './VideoFrontend/hooks/useChatContext/useChatContext';

/** How long the pulse after a new message lasts, in milliseconds */
export const ANIMATION_DURATION = 700;

const pulse = keyframes`
  0% { transform: scale(0.1); opacity: 0; }
  50% { opacity: 1; }
  100% { transform: scale(1.6); opacity: 0; }
`;

/** Props for ToggleChatButton */
export interface ToggleChatButtonProps {
  /** The button's height in pixels */
  height?: number;
}

/**
 * Opens and closes the town chat. A dot shows unread messages, and it pulses when a message
 * arrives while the chat is closed.
 */
export default function ToggleChatButton({ height = 36 }: ToggleChatButtonProps): JSX.Element {
  const [shouldAnimate, setShouldAnimate] = useState(false);
  const { isChatWindowOpen, setIsChatWindowOpen, conversation, hasUnreadMessages } =
    useChatContext();

  useEffect(() => {
    if (!shouldAnimate) {
      return undefined;
    }
    const timer = setTimeout(() => setShouldAnimate(false), ANIMATION_DURATION);
    return () => clearTimeout(timer);
  }, [shouldAnimate]);

  useEffect(() => {
    if (!conversation || isChatWindowOpen) {
      return undefined;
    }
    const handleNewMessage = () => setShouldAnimate(true);
    conversation.onMessageAdded(handleNewMessage);
    return () => {
      conversation.offMessageAdded(handleNewMessage);
    };
  }, [conversation, isChatWindowOpen]);

  return (
    <Button
      {...kitButtonProps(isChatWindowOpen ? 'amber' : 'quiet', height)}
      data-cy-chat-button
      onClick={() => setIsChatWindowOpen(!isChatWindowOpen)}
      isDisabled={!conversation}
      leftIcon={
        <Box position='relative' display='flex'>
          <ChatBubbleIcon fontSize='small' />
          {hasUnreadMessages && (
            <Box
              position='absolute'
              top='-3px'
              right='-4px'
              boxSize='9px'
              borderRadius='full'
              bg={kitColours.seafoam}
              data-testid='unread-dot'
            />
          )}
          {shouldAnimate && (
            <Box
              position='absolute'
              top='-6px'
              right='-7px'
              boxSize='15px'
              borderRadius='full'
              borderWidth='3px'
              borderColor={kitColours.seafoam}
              animation={`${pulse} ${ANIMATION_DURATION}ms ease-out`}
            />
          )}
        </Box>
      }>
      Chat
    </Button>
  );
}
