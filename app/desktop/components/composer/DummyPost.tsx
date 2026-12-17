import type { JSX } from 'solid-js';

import type { SignalizedPost } from '~/api/stores/posts';

import LiveRing from '~/com/components/LiveRing';
import ProfileAvatar from '~/com/components/ProfileAvatar';

export interface DummyPostProps {
	post: SignalizedPost;
}

const DummyPost = (props: DummyPostProps) => {
	return (() => {
		const post = props.post;
		const author = post.author;

		const record = () => post.record.value;

		return (
			<div class="flex min-w-0 gap-3 px-4 pt-3">
				<div class="flex shrink-0 flex-col items-center">
					<div class="relative h-9 w-9 overflow-hidden rounded-full">
						<ProfileAvatar
							uid={author.uid}
							did={author.did}
							src={author.avatar.value}
							labels={author.labels.value}
							class="h-full w-full"
						/>
						<LiveRing uid={author.uid} did={author.did} status={author.status.value} label />
					</div>
					<div class="-mb-4 mt-2 grow border-l-2 border-divider" />
				</div>

				<div class="min-w-0 grow">
					<div class="mb-0.5 flex gap-1 overflow-hidden text-sm text-muted-fg">
						{author.displayName.value && (
							<bdi class="overflow-hidden text-ellipsis whitespace-nowrap">
								<span class="font-bold text-primary">{author.displayName.value}</span>
							</bdi>
						)}

						<span class="overflow-hidden text-ellipsis whitespace-nowrap">@{author.handle.value}</span>
					</div>

					<div class="line-clamp-[12] whitespace-pre-wrap break-words text-sm">{record().text}</div>
				</div>
			</div>
		);
	}) as unknown as JSX.Element;
};

export default DummyPost;
