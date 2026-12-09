import type { OutreachTrack } from '@/prisma/generated/client';
import { toCsvLine } from '@/server/domain/csv';
import {
	DNC_COLUMNS,
	type ImportInput,
	PROSPECT_COLUMNS,
	readCsvRows,
	TRACKER_COLUMNS,
} from '@/server/domain/outreach-import';

/**
 * Fixtures for the Hermes outreach import (#324). The header lines are copied
 * verbatim from Hermes's real files on Dec 9, 2026, extra columns and all, so
 * the tests prove the importer reads the files as they actually are.
 */

export const REAL_PROSPECT_HEADER =
	'date_found,County/Region,Organization,Type,Phone,Email,Address,Website,Who to talk to / contact,Source URL,Notes,Priority,Suggested Contact,Organization Segment,Likely Animal-Welfare Pain Point,VolunteerReady Feature Fit,Best Plan / Pricing Angle,Tailored Subject Line,Tailored Email Draft,Short Phone Script,Recommended Outreach Channel,Follow-up Timing,outreach_status,fu1_variant';

export const REAL_TRACKER_HEADER =
	'lead_id,queue_channel,send_status,outreach_status,County,Organization,Organization Segment,Priority,Email,Phone,Website,Suggested Contact,Recommended Outreach Channel,Follow-up Timing,subject,body_text,short_phone_script,sent_at,resend_email_id,followup_1_due,followup_1_sent_at,followup_1_resend_email_id,followup_2_due,followup_2_sent_at,followup_2_resend_email_id,fu1_variant,last_error,source_csv,notes';

export const REAL_DNC_HEADER =
	'added_at,lead_id,organization,domain,email,reason,source,date';

/** A CSV file: the real header, then one line per row object. */
export function csvText(
	header: string,
	rows: Record<string, string>[],
): string {
	const columns = header.split(',');
	return [
		header,
		...rows.map((row) => toCsvLine(columns.map((c) => row[c] ?? ''))),
	].join('\n');
}

export function trackerRow(
	overrides: Record<string, string>,
): Record<string, string> {
	return {
		lead_id: 'AW-001',
		send_status: 'completed',
		County: 'Sacramento County',
		Organization: 'Example Rescue',
		Email: 'info@examplerescue.org',
		Website: 'https://examplerescue.org/',
		subject: 'Volunteer hours at Example Rescue',
		body_text: 'Hi there,\n\nA short note.\n\nVolunteerReady',
		sent_at: '2026-06-18T08:16:37',
		resend_email_id: 'resend-t1',
		followup_1_due: '2026-06-25',
		followup_1_sent_at: '2026-06-25T08:11:46',
		followup_1_resend_email_id: 'resend-fu1',
		followup_2_due: '2026-07-02',
		followup_2_sent_at: '2026-07-02T08:56:07',
		followup_2_resend_email_id: 'resend-fu2',
		...overrides,
	};
}

export function prospectRow(
	overrides: Record<string, string>,
): Record<string, string> {
	return {
		date_found: '2026-06-10',
		'County/Region': 'Sacramento County',
		Organization: 'Example Rescue',
		Email: 'info@examplerescue.org',
		Address: '1 Main St, Sacramento, CA 95814',
		Website: 'https://examplerescue.org/',
		'Source URL': 'https://examplerescue.org/contact',
		outreach_status: 'queued_for_email',
		...overrides,
	};
}

type FixtureInput = {
	prospects?: Partial<Record<OutreachTrack, Record<string, string>[]>>;
	trackers?: Partial<Record<OutreachTrack, Record<string, string>[]>>;
	doNotContact?: Record<string, string>[];
	complaints?: ImportInput['complaints'];
	replies?: ImportInput['replies'];
};

/** Builds an ImportInput through the same CSV parser the script uses. */
export function importInput(fixture: FixtureInput = {}): ImportInput {
	const tracks: OutreachTrack[] = ['ANIMAL_WELFARE', 'FOOD_BANK', 'YOUTH'];
	const byTrack = (
		rows: FixtureInput['prospects'],
		header: string,
		columns: readonly string[],
	) =>
		Object.fromEntries(
			tracks.map((t) => [
				t,
				readCsvRows(csvText(header, rows?.[t] ?? []), columns, t),
			]),
		) as ImportInput['prospects'];
	return {
		prospects: byTrack(
			fixture.prospects,
			REAL_PROSPECT_HEADER,
			PROSPECT_COLUMNS,
		),
		trackers: byTrack(fixture.trackers, REAL_TRACKER_HEADER, TRACKER_COLUMNS),
		doNotContact: readCsvRows(
			csvText(REAL_DNC_HEADER, fixture.doNotContact ?? []),
			DNC_COLUMNS,
			'dnc',
		),
		complaints: fixture.complaints ?? [],
		replies: fixture.replies ?? [],
	};
}
