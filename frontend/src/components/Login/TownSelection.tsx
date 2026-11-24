import React, { useCallback, useEffect, useState } from 'react';
import assert from 'assert';
import {
  Box,
  Button,
  Checkbox,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  Input,
  Stack,
  Table,
  TableCaption,
  Tbody,
  Td,
  Th,
  Thead,
  ToastId,
  Text,
  Tr,
  useToast,
} from '@chakra-ui/react';
import { Town } from '../../generated/client';
import useLoginController from '../../hooks/useLoginController';
import TownController from '../../classes/TownController';
import { useVideoCall } from '../VideoCall/VideoCallContext';
import { KIT_DIGIT_FONT } from '../../classes/impostor/hud/KitStyle';
import {
  loginField,
  loginHeading,
  loginLabel,
  loginSection,
  loginText,
} from '../VideoCall/callKit';
import { kitButtonProps, kitColours } from '../Town/interactables/ImpostorArcade/GraveyardKit';

/** The town table's column titles */
const townTableHead = {
  color: kitColours.amber,
  borderColor: 'rgba(244, 230, 200, 0.18)',
  fontFamily: KIT_DIGIT_FONT,
  fontSize: 'md',
  fontWeight: 'normal',
  letterSpacing: 'wider',
};

/** A town table cell */
const townTableCell = { borderColor: 'rgba(244, 230, 200, 0.12)' };

export default function TownSelection(): JSX.Element {
  const [userName, setUserName] = useState<string>('');
  const [newTownName, setNewTownName] = useState<string>('');
  const [newTownIsPublic, setNewTownIsPublic] = useState<boolean>(true);
  const [townIDToJoin, setTownIDToJoin] = useState<string>('');
  const [currentPublicTowns, setCurrentPublicTowns] = useState<Town[]>();
  const [isJoining, setIsJoining] = useState<boolean>(false);
  const loginController = useLoginController();
  const { setTownController, townsService } = loginController;
  const videoCall = useVideoCall();

  const toast = useToast();

  const updateTownListings = useCallback(() => {
    townsService.listTowns().then(towns => {
      setCurrentPublicTowns(towns.sort((a, b) => b.currentOccupancy - a.currentOccupancy));
    });
  }, [townsService]);
  useEffect(() => {
    updateTownListings();
    const timer = setInterval(updateTownListings, 2000);
    return () => {
      clearInterval(timer);
    };
  }, [updateTownListings]);

  const handleJoin = useCallback(
    async (coveyRoomID: string) => {
      let connectWatchdog: NodeJS.Timeout | undefined = undefined;
      let loadingToast: ToastId | undefined = undefined;
      try {
        if (!userName || userName.length === 0) {
          toast({
            title: 'Unable to join town',
            description: 'Please select a username',
            status: 'error',
          });
          return;
        }
        if (!coveyRoomID || coveyRoomID.length === 0) {
          toast({
            title: 'Unable to join town',
            description: 'Please enter a town ID',
            status: 'error',
          });
          return;
        }
        const isHighLatencyTownService =
          process.env.NEXT_PUBLIC_TOWNS_SERVICE_URL?.includes('onrender.com');
        connectWatchdog = setTimeout(() => {
          if (isHighLatencyTownService) {
            loadingToast = toast({
              title: 'Please be patient...',
              description:
                "The TownService is starting up - this may take 15-30 seconds, because it is hosted on a free Render.com service. Render.com's free tier automatically puts the TownService to sleep when it is inactive for 15 minutes.",
              status: 'info',
              isClosable: false,
              duration: null,
            });
          } else {
            loadingToast = toast({
              title: 'Connecting to town...',
              description: 'This is taking a bit longer than normal - please be patient...',
              status: 'info',
              isClosable: false,
              duration: null,
            });
          }
        }, 1000);
        setIsJoining(true);
        const newController = new TownController({
          userName,
          townID: coveyRoomID,
          loginController,
        });
        await newController.connect();
        const videoToken = newController.providerVideoToken;
        assert(videoToken);
        // AI assistance (Claude Code, prompted by Kush): video is not needed to play, so a call
        // that cannot connect is a warning and the player still enters the town
        try {
          await videoCall.join(videoToken);
        } catch (videoError) {
          toast({
            title: 'Video could not connect',
            description: `${videoError}. You can still play without video.`,
            status: 'warning',
          });
        }
        setIsJoining(false);
        if (loadingToast) {
          toast.close(loadingToast);
        }
        clearTimeout(connectWatchdog);
        setTownController(newController);
      } catch (err) {
        setIsJoining(false);
        if (loadingToast) {
          toast.close(loadingToast);
        }
        if (connectWatchdog) {
          clearTimeout(connectWatchdog);
        }
        if (err instanceof Error) {
          toast({
            title: 'Unable to connect to Towns Service',
            description: err.toString(),
            status: 'error',
          });
        } else {
          console.trace(err);
          toast({
            title: 'Unexpected error, see browser console for details.',
            status: 'error',
          });
        }
      }
    },
    [setTownController, userName, toast, videoCall, loginController],
  );

  const handleCreate = async () => {
    if (!userName || userName.length === 0) {
      toast({
        title: 'Unable to create town',
        description: 'Please select a username before creating a town',
        status: 'error',
      });
      return;
    }
    if (!newTownName || newTownName.length === 0) {
      toast({
        title: 'Unable to create town',
        description: 'Please enter a town name',
        status: 'error',
      });
      return;
    }
    const isHighLatencyTownService =
      process.env.NEXT_PUBLIC_TOWNS_SERVICE_URL?.includes('onrender.com');
    let loadingToast: ToastId | undefined = undefined;
    const connectWatchdog = setTimeout(() => {
      if (isHighLatencyTownService) {
        loadingToast = toast({
          title: 'Please be patient...',
          description:
            "The TownService is starting up - this may take 15-30 seconds, because it is hosted on a free Render.com service. Render.com's free tier automatically puts the TownService to sleep when it is inactive for 15 minutes.",
          status: 'info',
          isClosable: false,
          duration: null,
        });
      } else {
        loadingToast = toast({
          title: 'Connecting to town...',
          description: 'This is taking a bit longer than normal - please be patient...',
          status: 'info',
          isClosable: false,
          duration: null,
        });
      }
    }, 2000);
    setIsJoining(true);
    try {
      const newTownInfo = await townsService.createTown({
        friendlyName: newTownName,
        isPubliclyListed: newTownIsPublic,
      });
      clearTimeout(connectWatchdog);
      setIsJoining(false);
      if (loadingToast) {
        toast.close(loadingToast);
      }
      let privateMessage = <></>;
      if (!newTownIsPublic) {
        privateMessage = (
          <p>
            This town will NOT be publicly listed. To re-enter it, you will need to use this ID:{' '}
            {newTownInfo.townID}
          </p>
        );
      }
      toast({
        title: `Town ${newTownName} is ready to go!`,
        description: (
          <>
            {privateMessage}Please record these values in case you need to change the town:
            <br />
            Town ID: {newTownInfo.townID}
            <br />
            Town Editing Password: {newTownInfo.townUpdatePassword}
          </>
        ),
        status: 'success',
        isClosable: true,
        duration: null,
      });
      await handleJoin(newTownInfo.townID);
    } catch (err) {
      clearTimeout(connectWatchdog);
      setIsJoining(false);
      if (loadingToast) {
        toast.close(loadingToast);
      }
      if (err instanceof Error) {
        toast({
          title: 'Unable to connect to Towns Service',
          description: err.toString(),
          status: 'error',
        });
      } else {
        console.trace(err);
        toast({
          title: 'Unexpected error, see browser console for details.',
          status: 'error',
        });
      }
    }
  };

  // AI assistance (Claude Code, prompted by Kush): the form wears the game's art kit (callKit.ts);
  // every label, placeholder and test id is the starter's
  const joinButton = kitButtonProps('amber', 40);
  return (
    <>
      <form>
        <Stack spacing={4}>
          <Box {...loginSection}>
            <Heading as='h2' {...loginHeading}>
              Select a username
            </Heading>

            <FormControl>
              <FormLabel htmlFor='name' {...loginLabel}>
                Name
              </FormLabel>
              <Input
                {...loginField}
                autoFocus
                name='name'
                placeholder='Your name'
                value={userName}
                onChange={event => setUserName(event.target.value)}
              />
            </FormControl>
          </Box>
          <Box {...loginSection}>
            <Heading as='h2' {...loginHeading}>
              Create a New Town
            </Heading>
            <Flex gap={4} alignItems='flex-end' wrap='wrap'>
              <Box flex='1' minW='200px'>
                <FormControl>
                  <FormLabel htmlFor='townName' {...loginLabel}>
                    New Town Name
                  </FormLabel>
                  <Input
                    {...loginField}
                    name='townName'
                    placeholder='New Town Name'
                    value={newTownName}
                    onChange={event => setNewTownName(event.target.value)}
                  />
                </FormControl>
              </Box>
              <Box>
                <FormControl>
                  <FormLabel htmlFor='isPublic' {...loginLabel}>
                    Publicly Listed
                  </FormLabel>
                  <Checkbox
                    id='isPublic'
                    name='isPublic'
                    colorScheme='orange'
                    size='lg'
                    mb={2}
                    isChecked={newTownIsPublic}
                    onChange={e => {
                      setNewTownIsPublic(e.target.checked);
                    }}
                  />
                </FormControl>
              </Box>
              <Box>
                <Button
                  {...joinButton}
                  data-testid='newTownButton'
                  onClick={handleCreate}
                  isLoading={isJoining}
                  disabled={isJoining}>
                  Create
                </Button>
              </Box>
            </Flex>
          </Box>
          <Heading as='h2' {...loginHeading} textAlign='center' color={kitColours.muted} mb={0}>
            -or-
          </Heading>

          <Box {...loginSection}>
            <Heading as='h2' {...loginHeading}>
              Join an Existing Town
            </Heading>
            <Flex gap={4} alignItems='flex-end'>
              <FormControl>
                <FormLabel htmlFor='townIDToJoin' {...loginLabel}>
                  Town ID
                </FormLabel>
                <Input
                  {...loginField}
                  name='townIDToJoin'
                  placeholder='ID of town to join, or select from list'
                  value={townIDToJoin}
                  onChange={event => setTownIDToJoin(event.target.value)}
                />
              </FormControl>
              <Button
                {...joinButton}
                data-testid='joinTownByIDButton'
                onClick={() => handleJoin(townIDToJoin)}
                isLoading={isJoining}
                disabled={isJoining}>
                Connect
              </Button>
            </Flex>

            <Heading as='h4' {...loginHeading} fontSize='15px' mt={5}>
              Select a public town to join
            </Heading>
            <Box maxH='500px' overflowY='auto'>
              <Table size='sm' {...loginText}>
                <TableCaption placement='bottom' color={kitColours.muted}>
                  Publicly Listed Towns
                </TableCaption>
                <Thead>
                  <Tr>
                    <Th {...townTableHead}>Town Name</Th>
                    <Th {...townTableHead}>Town ID</Th>
                    <Th {...townTableHead}>Activity</Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {currentPublicTowns?.map(town => (
                    <Tr key={town.townID}>
                      <Td role='cell' {...townTableCell}>
                        {town.friendlyName}
                      </Td>
                      <Td role='cell' {...townTableCell} fontFamily={KIT_DIGIT_FONT} fontSize='lg'>
                        {town.townID}
                      </Td>
                      <Td role='cell' {...townTableCell}>
                        <Flex alignItems='center' justifyContent='space-between' gap={4}>
                          <Text fontFamily={KIT_DIGIT_FONT} fontSize='lg'>
                            {town.currentOccupancy}/{town.maximumOccupancy}
                          </Text>
                          <Button
                            {...kitButtonProps('quiet', 36)}
                            onClick={() => handleJoin(town.townID)}
                            disabled={town.currentOccupancy >= town.maximumOccupancy || isJoining}
                            isLoading={isJoining}>
                            Connect
                          </Button>
                        </Flex>
                      </Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </Box>
          </Box>
        </Stack>
      </form>
    </>
  );
}
