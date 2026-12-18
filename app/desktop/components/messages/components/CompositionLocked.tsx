export interface CompositionLockedProps {
	permanent?: boolean;
}

const CompositionLocked = (props: CompositionLockedProps) => {
	return (
		<div class="px-3 pb-4">
			<div class="rounded-md bg-secondary/20 px-3 py-3">
				<p class="text-sm font-bold">This group is locked.</p>
				<p class="text-de text-muted-fg">
					{props.permanent
						? `Nobody can send messages here anymore.`
						: `Nobody can send messages until it's unlocked.`}
				</p>
			</div>
		</div>
	);
};

export default CompositionLocked;
