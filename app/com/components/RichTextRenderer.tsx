import { type JSX } from 'solid-js';

import { segmentRichText } from '~/api/richtext/segmentize';
import type { Facet, FacetFeature } from '~/api/richtext/types';

import { LINK_EXTERNAL, LINK_PROFILE, LINK_TAG, type Linking, useLinking } from './Link';

export interface RichTextRendererProps {
	text: string;
	facets: Facet[] | undefined;
	/** Replaces the look of links, for text on a coloured background */
	linkClass?: string;
}

const RichTextRenderer = (props: RichTextRendererProps) => {
	const linking = useLinking();

	return (() => {
		const text = props.text;
		const facets = props.facets;

		if (facets === undefined || facets.length === 0) {
			return text;
		}

		const nodes: JSX.Element[] = [];
		const segments = segmentRichText(text, facets);

		for (let idx = 0, len = segments.length; idx < len; idx++) {
			const { text, feature } = segments[idx];

			const to = feature && getFacetLinking(feature, text);

			if (to !== undefined) {
				const link: JSX.Element = linking.render({
					to: to,
					children: text,
					class: props.linkClass ?? 'text-link hover:underline',
				});

				nodes.push(link);
			} else {
				nodes.push(text);
			}
		}

		return nodes;
	}) as unknown as JSX.Element;
};

export default RichTextRenderer;

/** Where a facet goes, `text` being the link's text as it's shown. */
export const getFacetLinking = (feature: FacetFeature, text: string): Linking | undefined => {
	switch (feature.$type) {
		case 'app.bsky.richtext.facet#link':
			return { type: LINK_EXTERNAL, url: feature.uri, text: text };
		case 'app.bsky.richtext.facet#mention':
			return { type: LINK_PROFILE, actor: feature.did };
		case 'app.bsky.richtext.facet#tag':
			return { type: LINK_TAG, tag: feature.tag };
	}
};
