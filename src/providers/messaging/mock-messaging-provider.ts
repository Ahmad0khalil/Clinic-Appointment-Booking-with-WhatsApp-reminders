import type {
  MessagingProvider,
  OutgoingMessage,
} from "./messaging-provider";

export function createMockMessagingProvider(
  writeToConsole: (renderedText: string) => void = (renderedText) =>
    console.log(renderedText),
): MessagingProvider {
  return {
    async send(message: OutgoingMessage) {
      writeToConsole(message.renderedText);
      return {
        status: "accepted",
        providerReference: `mock:${message.messageLogId}`,
      };
    },
  };
}
