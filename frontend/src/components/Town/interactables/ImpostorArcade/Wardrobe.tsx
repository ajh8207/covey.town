// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The wardrobe: where a player picks a hat, a pet, a visor colour, a suit pattern and a name
// plate in the lobby. Everything is free and only for show. A pick is applied at once in this
// browser and sent to the server by the lobby screen, which also shows it to everyone else.
import {
  Box,
  Button,
  Flex,
  HStack,
  Image,
  Modal,
  ModalBody,
  ModalContent,
  ModalOverlay,
  SimpleGrid,
  Text,
  VStack,
} from '@chakra-ui/react';
import React, { useCallback, useEffect, useState } from 'react';
import {
  catalogue,
  COSMETIC_SLOTS,
  CosmeticSlot,
  slotTitles,
  lookOf,
  visorColour,
} from '../../../../classes/impostor/cosmetics/CosmeticsCatalogue';
import { itemImageUrl, skinImageUrl } from '../../../../classes/impostor/cosmetics/CosmeticImages';
import { loadManifest, onManifest } from '../../../../classes/impostor/cosmetics/CosmeticManifest';
import { nameplateStyle } from '../../../../classes/impostor/cosmetics/Nameplates';
import { crewProfiles } from '../../../../classes/impostor/crew/CrewProfile';
import { KIT_DISPLAY_FONT } from '../../../../classes/impostor/hud/KitStyle';
import CrewPortrait from './CrewPortrait';
import {
  crewColourCss,
  kitButtonProps,
  kitColours,
  kitOverlay,
  kitPanelProps,
} from './GraveyardKit';

export interface WardrobeProps {
  /** Whether the wardrobe is on screen */
  isOpen: boolean;
  /** Called when the player puts the wardrobe away */
  onClose: () => void;
  /** The player who is dressing */
  playerID: string;
  /** The name shown on the name plate preview */
  playerName: string;
}

/** The picture of one item in the grid. */
function ItemPicture({
  slot,
  id,
  colour,
  name,
}: {
  slot: CosmeticSlot;
  id: string;
  colour: string;
  name: string;
}): JSX.Element {
  if (slot === 'hat' || slot === 'pet') {
    return <Image src={itemImageUrl(slot, id)} alt='' h='62px' w='62px' draggable={false} />;
  }
  if (slot === 'visor') {
    const tint = visorColour(id) ?? 0;
    return (
      <Box
        w='58px'
        h='40px'
        my='11px'
        borderRadius='16px'
        borderWidth='4px'
        borderColor={kitColours.ink}
        bg={`#${tint.toString(16).padStart(6, '0')}`}
      />
    );
  }
  if (slot === 'skin') {
    return (
      <Box
        w='58px'
        h='58px'
        my='2px'
        borderRadius='12px'
        borderWidth='3px'
        borderColor={kitColours.ink}
        bgColor={colour}
        sx={{
          backgroundImage: `url(${skinImageUrl(id, 116, 116)})`,
          backgroundSize: '100% 100%',
          backgroundBlendMode: 'multiply',
        }}
      />
    );
  }
  return (
    <Box h='62px' display='flex' alignItems='center'>
      <Box as='span' fontSize='xs' maxW='86px' overflow='hidden' style={nameplateStyle(id)}>
        {name}
      </Box>
    </Box>
  );
}

/** The wardrobe panel. */
export default function Wardrobe({
  isOpen,
  onClose,
  playerID,
  playerName,
}: WardrobeProps): JSX.Element {
  const [slot, setSlot] = useState<CosmeticSlot>('hat');
  const [, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(version => version + 1), []);
  useEffect(() => crewProfiles.subscribe(refresh), [refresh]);
  useEffect(() => {
    const stop = onManifest(refresh);
    if (isOpen) {
      loadManifest();
    }
    return stop;
  }, [isOpen, refresh]);

  const profile = crewProfiles.profileOf(playerID);
  const colour = crewColourCss(playerID);
  const picked = profile[slot];

  const tile = (id: string | undefined, label: string, picture: JSX.Element) => {
    const isPicked = picked === id;
    return (
      <Button
        key={id ?? 'none'}
        variant='unstyled'
        h='106px'
        minW={0}
        display='flex'
        flexDirection='column'
        alignItems='center'
        justifyContent='center'
        borderRadius='lg'
        borderWidth='3px'
        borderColor={isPicked ? kitColours.amber : kitColours.glass}
        bg={isPicked ? 'rgba(245, 165, 74, 0.2)' : 'rgba(12, 10, 26, 0.55)'}
        _hover={{ borderColor: kitColours.cream }}
        aria-pressed={isPicked}
        onClick={() => crewProfiles.setCosmetic(playerID, slot, id)}
        data-testid={`wardrobe-item-${slot}-${id ?? 'none'}`}>
        {picture}
        <Text fontSize='xs' fontWeight={700} mt={1} color={kitColours.cream}>
          {label}
        </Text>
      </Button>
    );
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size='5xl' isCentered>
      <ModalOverlay {...kitOverlay} />
      <ModalContent bg='transparent' boxShadow='none' maxW='min(960px, 94vw)'>
        <ModalBody p={0}>
          <Box {...kitPanelProps('lg')} data-testid='wardrobe'>
            <Flex justify='space-between' align='center' mb={3}>
              <Text fontFamily={KIT_DISPLAY_FONT} fontSize='28px' color={kitColours.amber}>
                WARDROBE
              </Text>
              <Button {...kitButtonProps('quiet', 40)} onClick={onClose}>
                Done
              </Button>
            </Flex>
            <Flex gap={4} direction={{ base: 'column', md: 'row' }}>
              <VStack flex='none' w={{ base: '100%', md: '250px' }} spacing={3} justify='flex-end'>
                <Box pt='124px'>
                  <CrewPortrait
                    colour={colour}
                    height='220px'
                    look={lookOf(profile)}
                    showPet
                    animatePet
                  />
                </Box>
                <Box as='span' fontWeight={700} style={nameplateStyle(profile.nameplate)}>
                  {playerName}
                </Box>
              </VStack>
              <Box flex='1' minW={0}>
                <HStack spacing={2} mb={3} flexWrap='wrap'>
                  {COSMETIC_SLOTS.map(each => (
                    <Button
                      key={each}
                      {...kitButtonProps(each === slot ? 'amber' : 'quiet', 36)}
                      aria-pressed={each === slot}
                      onClick={() => setSlot(each)}
                      data-testid={`wardrobe-tab-${each}`}>
                      {slotTitles[each]}
                    </Button>
                  ))}
                </HStack>
                <SimpleGrid columns={{ base: 3, md: 5 }} spacing={2} maxH='46vh' overflowY='auto'>
                  {tile(
                    undefined,
                    'None',
                    <Box h='62px' display='flex' alignItems='center' color={kitColours.muted}>
                      <Text fontSize='3xl'>∅</Text>
                    </Box>,
                  )}
                  {catalogue[slot].map(item =>
                    tile(
                      item.id,
                      item.name,
                      <ItemPicture slot={slot} id={item.id} colour={colour} name={playerName} />,
                    ),
                  )}
                </SimpleGrid>
              </Box>
            </Flex>
          </Box>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}
