import { type Component, lazy } from 'solid-js';

import {
	VIEW_ABOUT,
	VIEW_ACCOUNTS,
	VIEW_ACCOUNT_CONFIG,
	VIEW_ACTIVITY_SUBSCRIPTIONS,
	VIEW_ADDITIONAL_LANGUAGE,
	VIEW_CONTENT,
	VIEW_EXCLUDED_TRANSLATION,
	VIEW_HIDDEN_REPOSTERS,
	VIEW_IMPORT_EXPORT_SETTINGS,
	VIEW_IMPORT_SETTINGS,
	VIEW_INTERFACE,
	VIEW_KEYWORD_FILTERS,
	VIEW_KEYWORD_FILTER_FORM,
	VIEW_LABELER_CONFIG,
	VIEW_LABELER_POPULAR,
	VIEW_MODERATION,
	VIEW_MUTED_WORDS,
	VIEW_MUTED_WORD_FORM,
	VIEW_TAG_GROUPS,
	VIEW_TAG_GROUP_FORM,
	VIEW_TEMPORARY_MUTES,
	type View,
	type ViewType,
} from './_router';

const AboutView = lazy(() => import('./AboutView'));
const AccountsView = lazy(() => import('./AccountsView'));
const ContentView = lazy(() => import('./ContentView'));
const InterfaceView = lazy(() => import('./InterfaceView'));
const KeywordFiltersView = lazy(() => import('./KeywordFiltersView'));
const ModerationView = lazy(() => import('./ModerationView'));
const ImportExportSettingsView = lazy(() => import('./ImportExportSettingsView'));

const AccountConfigView = lazy(() => import('./account/AccountConfigView'));

const ActivitySubscriptionsView = lazy(() => import('./activity-subscriptions/ActivitySubscriptionsView'));

const HiddenRepostersView = lazy(() => import('./content-filters/HiddenRepostersView'));
const LabelerConfigView = lazy(() => import('./content-filters/LabelerConfigView'));
const LabelerPopularView = lazy(() => import('./content-filters/LabelerPopularView'));
const TemporaryMutesView = lazy(() => import('./content-filters/TemporaryMutesView'));

const KeywordFilterFormView = lazy(() => import('./keyword-filters/KeywordFilterFormView'));

const MutedWordFormView = lazy(() => import('./muted-words/MutedWordFormView'));
const MutedWordsView = lazy(() => import('./muted-words/MutedWordsView'));

const AdditionalLanguageView = lazy(() => import('./languages/AdditionalLanguageView'));
const ExcludedTranslationView = lazy(() => import('./languages/ExcludedTranslationView'));

const TagGroupFormView = lazy(() => import('./tag-groups/TagGroupFormView'));
const TagGroupsView = lazy(() => import('./tag-groups/TagGroupsView'));

const ImportSettingsView = lazy(() => import('./import-export/ImportSettingsView'));

const views: Record<ViewType, Component> = {
	[VIEW_ABOUT]: AboutView,
	[VIEW_ACCOUNTS]: AccountsView,
	[VIEW_INTERFACE]: InterfaceView,
	[VIEW_MODERATION]: ModerationView,
	[VIEW_IMPORT_EXPORT_SETTINGS]: ImportExportSettingsView,
	[VIEW_IMPORT_SETTINGS]: ImportSettingsView,
	[VIEW_KEYWORD_FILTERS]: KeywordFiltersView,
	[VIEW_CONTENT]: ContentView,

	[VIEW_ACCOUNT_CONFIG]: AccountConfigView,

	[VIEW_ACTIVITY_SUBSCRIPTIONS]: ActivitySubscriptionsView,

	[VIEW_HIDDEN_REPOSTERS]: HiddenRepostersView,
	[VIEW_LABELER_CONFIG]: LabelerConfigView,
	[VIEW_LABELER_POPULAR]: LabelerPopularView,
	[VIEW_TEMPORARY_MUTES]: TemporaryMutesView,

	[VIEW_KEYWORD_FILTER_FORM]: KeywordFilterFormView,

	[VIEW_MUTED_WORDS]: MutedWordsView,
	[VIEW_MUTED_WORD_FORM]: MutedWordFormView,

	[VIEW_ADDITIONAL_LANGUAGE]: AdditionalLanguageView,
	[VIEW_EXCLUDED_TRANSLATION]: ExcludedTranslationView,

	[VIEW_TAG_GROUPS]: TagGroupsView,
	[VIEW_TAG_GROUP_FORM]: TagGroupFormView,
};

const SettingsRouterView = ({ view }: { view: View }) => {
	const Component = views[view.type];

	if (Component) {
		return <Component />;
	}
};

export default SettingsRouterView;
