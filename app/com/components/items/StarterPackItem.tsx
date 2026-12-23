import UsersIcon from 'lucide-solid/icons/users';
import type { JSX } from 'solid-js';

import { renderPeopleCount } from '~/api/display';
import type { StarterPackSummary } from '~/api/queries/get-starter-pack';
import { getRecordId } from '~/api/utils/misc';

import { Interactive } from '../../primitives/interactive';
import { LINK_STARTER_PACK, Link } from '../Link';

export interface StarterPackItemProps {
	pack: StarterPackSummary;
}

const starterPackItemInteractive = Interactive({ variant: 'muted', class: 'w-full' });

const StarterPackItem = (props: StarterPackItemProps) => {
	return (() => {
		const pack = props.pack;
		const { creator, peopleCount } = pack;

		return (
			<Link
				to={{ type: LINK_STARTER_PACK, actor: creator.did, rkey: getRecordId(pack.uri) }}
				class={starterPackItemInteractive}
			>
				<div class="flex gap-3 px-[--row-x] py-[--row-y]">
					<div class="grid h-12 w-12 shrink-0 place-items-center rounded-md bg-accent text-accent-fg">
						<UsersIcon class="text-2xl" />
					</div>

					<div class="flex min-w-0 grow flex-col gap-1">
						<div class="my-auto min-w-0 text-sm">
							<p class="overflow-hidden text-ellipsis whitespace-nowrap font-bold">{pack.name}</p>
							<p class="overflow-hidden text-ellipsis whitespace-nowrap text-muted-fg">
								{`Starter pack by @${creator.handle.value}`}
							</p>
						</div>

						<div class="line-clamp-3 break-words text-sm empty:hidden">{pack.description}</div>

						{peopleCount !== undefined && (
							<p class="text-sm text-muted-fg">{renderPeopleCount(peopleCount)}</p>
						)}
					</div>
				</div>
			</Link>
		);
	}) as unknown as JSX.Element;
};

export default StarterPackItem;
