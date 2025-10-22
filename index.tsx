/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import {GoogleGenAI} from '@google/genai';
import {ChatState, marked, Playground} from './playground';
import {CONST_SYSTEM_PROMPT} from './systemprompt';
import {CONST_INITIAL_STORY} from './initialstory';

const SYSTEM_INSTRUCTIONS = CONST_SYSTEM_PROMPT;

const EMPTY_CODE = `# Your story begins...`;

const STARTUP_CODE = CONST_INITIAL_STORY;

const EXAMPLE_PROMPTS = [
  'Continue the story, focusing on the protagonist\'s next move.',
  'Add a commentator\'s analysis of the protagonist\'s last statement.',
  'Introduce a complication using the "Crash" routine.',
  'Write a scene about a corporate espionage deal using the tandem narrative style.',
];

const ai = new GoogleGenAI({
  apiKey: globalThis.process.env.GEMINI_API_KEY,
  apiVersion: 'v1alpha',
});

function createAiChat() {
  return ai.chats.create({
    model: 'gemini-2.5-pro',
    config: {
      systemInstruction: SYSTEM_INSTRUCTIONS,
      thinkingConfig: {
        includeThoughts: true,
      },
    },
  });
}

let aiChat = createAiChat();

document.addEventListener('DOMContentLoaded', async (event) => {
  const rootElement = document.querySelector('#root')! as HTMLElement;

  // FIX: Use document.createElement to correctly instantiate the Lit component
  // as a DOM node, resolving the TypeScript error with appendChild.
  const playground = document.createElement('gdm-playground') as Playground;
  rootElement.appendChild(playground);

  playground.sendMessageHandler = async (
    input: string,
    role: string,
    code: string,
    codeHasChanged: boolean,
  ) => {
    console.log(
      'sendMessageHandler',
      input,
      role,
      code,
      'codeHasChanged:',
      codeHasChanged,
    );

    const {thinking, text} = playground.addMessage('assistant', '');
    const message = [];

    // Construct the context for the AI.
    let fullPrompt = `My current story is:\n\n\`\`\`markdown\n${code}\n\`\`\`\n\nMy request is: ${input}`;

    // If the story has changed since the last interaction, make that explicit.
    if (codeHasChanged) {
      fullPrompt = `I have updated the story. Here is the new version:\n\n\`\`\`markdown\n${code}\n\`\`\`\n\nNow, please apply this request: ${input}`;
    }

    message.push({
      role: 'user',
      text: fullPrompt,
    });


    playground.setChatState(ChatState.GENERATING);

    let newStory = '';
    let thought = '';

    try {
      const res = await aiChat.sendMessageStream({message});

      for await (const chunk of res) {
        for (const candidate of chunk.candidates ?? []) {
          for (const part of candidate.content.parts ?? []) {
            if (part.thought) {
              playground.setChatState(ChatState.THINKING);
              thought += part.text;
              thinking.innerHTML = await marked.parse(thought);
              thinking.parentElement.classList.remove('hidden');
            } else if (part.text) {
              playground.setChatState(ChatState.WRITING);
              newStory += part.text;
            }
          }
        }
      }
      // FIX: The type `GoogleGenAI.ClientError` was causing a namespace error.
      // Changed to `any` to handle generic errors, as only `e.message` is used.
    } catch (e: any)
    {
      console.error('GenAI SDK Error:', e.message);
      let message = e.message;
      const splitPos = e.message.indexOf('{');
      if (splitPos > -1) {
        const msgJson = e.message.substring(splitPos);
        try {
          const sdkError = JSON.parse(msgJson);
          if (sdkError.error) {
            message = sdkError.error.message;
            message = await marked.parse(message);
          }
        } catch (e) {
          console.error('Unable to parse the error message:', e);
        }
      }
      const {text} = playground.addMessage('error', '');
      text.innerHTML = message;
      playground.setChatState(ChatState.IDLE);
      return;
    }

    // close thinking block
    thinking.parentElement.removeAttribute('open');
    playground.scrollToTheEnd();

    // If the model returned a new story, update the editor and show a
    // confirmation message in chat.
    if (newStory.trim().length > 0) {
      playground.setCode(newStory);
      text.innerHTML = 'I have updated the story.';
    } else if (thought.trim().length > 0) {
      // If the answer was just a thought process and no new story.
      text.innerHTML = 'Done.';
    } else {
      // If there was no output.
      playground.addMessage('SYSTEM', 'There was no new story update.');
      text.parentElement.classList.add('hidden'); // Hide the empty assistant bubble
    }
    playground.setChatState(ChatState.IDLE);
  };

  playground.resetHandler = async () => {
    aiChat = createAiChat();
  };

  playground.setDefaultCode(EMPTY_CODE);
  playground.addMessage(
    'USER',
    'Using the Tandem Narrative Style, so far we have this:',
  );
  playground.addMessage('ASSISTANT', 'Analysis initiated. The story has been updated.');
  playground.setCode(STARTUP_CODE);
  playground.setInputField(
    EXAMPLE_PROMPTS[Math.floor(Math.random() * EXAMPLE_PROMPTS.length)],
  );
});