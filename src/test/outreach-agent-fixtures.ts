import type { OutreachTouch, OutreachTrack } from '@/prisma/generated/client';

/** Test fixtures for the outreach agent API: copy that passes every check. */

export const POSTAL = 'VolunteerReady, 123 Test St, Sacramento, CA 95814';

export function goodCopy(
	touch: OutreachTouch,
	overrides: Partial<{ subject: string; text: string; html: string }> = {},
) {
	const link =
		'https://volunteerready.org/?utm_source=outreach&utm_medium=email&utm_campaign=aw';
	return {
		touch,
		subject: `Volunteer hours (${touch})`,
		text: `Hi there,\n\nA short note. ${link}\n\nIf this isn't relevant, reply and I'll stop contacting you.\n\n${POSTAL}`,
		html: `<p>Hi there,</p><p>A short note. <a href="${link}">VolunteerReady</a></p><p>If this isn't relevant, reply and I'll stop contacting you.</p><p>${POSTAL}</p>`,
		...overrides,
	};
}

export const TOUCHES: Record<OutreachTrack, OutreachTouch[]> = {
	YOUTH: ['T1', 'FU1'],
	ANIMAL_WELFARE: ['T1', 'FU1', 'FU2'],
	FOOD_BANK: ['T1', 'FU1', 'FU2'],
};

export function batchEntry(prospectId: string, track: OutreachTrack) {
	return { prospectId, touches: TOUCHES[track].map((t) => goodCopy(t)) };
}

export function prospectSubmission(overrides: Record<string, unknown> = {}) {
	return {
		track: 'ANIMAL_WELFARE',
		orgName: 'Example Rescue',
		state: 'ca',
		website: 'https://www.examplerescue.org/',
		email: 'Info@ExampleRescue.org',
		contactName: 'Volunteer Office',
		evidence: [
			{
				url: 'https://examplerescue.org/volunteer',
				quote: 'Email info@examplerescue.org',
			},
		],
		...overrides,
	};
}
