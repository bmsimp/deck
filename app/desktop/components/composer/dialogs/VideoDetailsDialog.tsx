import { For, batch, createSignal } from 'solid-js';
import TextareaAutosize from 'solid-textarea-autosize';

import { EOF_WS_RE } from '~/api/richtext/composer';

import { closeModal } from '~/com/globals/modals';

import { languageNamesStrict } from '~/utils/intl/display-names';
import { CODE2S } from '~/utils/intl/languages';
import { type ComposedVideo, MAX_CAPTIONS, getCaptionError } from '~/utils/video';

import { Button } from '~/com/primitives/button';
import { DialogBody, DialogHeader, DialogRoot, DialogTitle } from '~/com/primitives/dialog';
import { IconButton } from '~/com/primitives/icon-button';
import { Textarea } from '~/com/primitives/textarea';

import { getBlobSrc } from '~/com/components/BlobImage';
import DialogOverlay from '~/com/components/dialogs/DialogOverlay';
import SelectInput from '~/com/components/inputs/SelectInput';

import AddIcon from '~/com/icons/baseline-add';
import CloseIcon from '~/com/icons/baseline-close';
import DeleteIcon from '~/com/icons/baseline-delete';

export interface VideoDetailsDialogProps {
	/** Expected to be static */
	video: ComposedVideo;
	/** Language to suggest for captions, expected to be static */
	language: string | undefined;
}

const LANGUAGE_OPTIONS = CODE2S.flatMap((code) => {
	const name = languageNamesStrict.of(code);
	return name ? [{ value: code, label: name }] : [];
}).sort((a, b) => a.label.localeCompare(b.label));

const VideoDetailsDialog = ({ video, language = 'en' }: VideoDetailsDialogProps) => {
	let fileInputRef!: HTMLInputElement;

	const [text, setText] = createSignal(video.alt.peek());
	const [captions, setCaptions] = createSignal(video.captions.slice());
	const [error, setError] = createSignal<string>();

	const hasDuplicates = () => new Set(captions().map((caption) => caption.lang)).size !== captions().length;

	// Post languages can have a region, which the list doesn't
	const suggested = language.split('-')[0];

	const addCaption = async (file: File) => {
		const error = await getCaptionError(file);

		setError(error);
		if (error) {
			return;
		}

		const used = captions().map((caption) => caption.lang);
		const codes = [suggested, ...LANGUAGE_OPTIONS.map((option) => option.value)];
		const lang = codes.find((code) => !used.includes(code))!;

		// Browsers don't always know the type, and the upload needs it
		setCaptions([...captions(), { lang, file: new File([file], file.name, { type: 'text/vtt' }) }]);
	};

	return (
		<DialogOverlay>
			<div class={/* @once */ DialogRoot({ size: 'md', fullHeight: true })}>
				<div class={/* @once */ DialogHeader({ divider: true })}>
					<button
						title="Close dialog"
						type="button"
						onClick={closeModal}
						class={/* @once */ IconButton({ edge: 'left' })}
					>
						<CloseIcon />
					</button>

					<h1 class={/* @once */ DialogTitle()}>Video description and captions</h1>

					<button
						disabled={hasDuplicates()}
						onClick={() => {
							closeModal();

							batch(() => {
								video.alt.value = text().replace(EOF_WS_RE, '');
								video.captions = captions();
							});
						}}
						class={/* @once */ Button({ variant: 'primary', size: 'xs' })}
					>
						Save
					</button>
				</div>

				<div class={/* @once */ DialogBody({ class: 'flex flex-col', padded: false, scrollable: true })}>
					<div class="flex min-h-40 grow basis-0 items-center justify-center bg-secondary/10 p-4">
						<video src={getBlobSrc(video.file)} controls class="h-full min-h-0 w-full min-w-0" />
					</div>

					<label class="block shrink-0 p-4">
						<span class="mb-2 block text-sm font-medium leading-6 text-primary">Description</span>

						<TextareaAutosize
							value={text()}
							onInput={(ev) => setText(ev.target.value)}
							autofocus
							minRows={2}
							maxRows={6}
							class={/* @once */ Textarea()}
						/>
					</label>

					<div class="flex shrink-0 flex-col gap-3 p-4 pt-0">
						<span class="text-sm font-medium leading-6 text-primary">Captions</span>

						<For each={captions()}>
							{(caption, index) => (
								<div class="flex min-w-0 items-center gap-2">
									<span class="min-w-0 grow overflow-hidden text-ellipsis whitespace-nowrap text-sm">
										{/* @once */ caption.file.name}
									</span>

									<SelectInput
										value={/* @once */ caption.lang}
										options={LANGUAGE_OPTIONS}
										onChange={(lang) => setCaptions(captions().with(index(), { ...caption, lang }))}
									/>

									<button
										title="Remove these captions"
										onClick={() => setCaptions(captions().toSpliced(index(), 1))}
										class={/* @once */ IconButton({ edge: 'right' })}
									>
										<DeleteIcon />
									</button>
								</div>
							)}
						</For>

						{hasDuplicates() && (
							<p class="text-de text-negative">Choose a different language for each caption file.</p>
						)}
						{error() && <p class="text-de text-negative">{error()}</p>}

						<input
							ref={fileInputRef}
							type="file"
							accept=".vtt,text/vtt"
							onChange={() => {
								const file = fileInputRef.files![0];

								fileInputRef.value = '';
								if (file) {
									addCaption(file);
								}
							}}
							class="hidden"
						/>

						<div>
							<button
								disabled={captions().length >= MAX_CAPTIONS}
								onClick={() => fileInputRef.click()}
								class={/* @once */ Button({ variant: 'outline', size: 'xs' })}
							>
								<AddIcon class="mr-2" />
								Add captions (.vtt)
							</button>
						</div>
					</div>
				</div>
			</div>
		</DialogOverlay>
	);
};

export default VideoDetailsDialog;
