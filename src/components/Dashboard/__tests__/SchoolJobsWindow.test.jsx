import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
vi.mock('../../Windows/FloatingWindow', () => ({ default: ({ children }) => <div>{children}</div> }));

import SchoolJobsWindow from '../SchoolJobsWindow';

const SCHOOL = {
    id: 'school-1',
    name: 'International School',
    policy: 'direct_email_ok',
    contact_email: 'recruitment@school.ch',
    portal_url: 'https://school.ch',
    jobs_page_url: 'https://school.ch/careers',
};

const JOB = {
    id: 'job-1',
    school_id: SCHOOL.id,
    title: 'IT Manager',
    description_snippet: 'Lead infrastructure and support the school community.',
    date_detected: '2026-10-02T10:00:00Z',
    role_score: '1.00',
    urgency_score: 70,
    url: null,
};

const schoolData = (job = JOB) => ({
    schools: [SCHOOL],
    jobs: [job],
    loading: false,
    error: null,
    refreshing: false,
    triggerScrape: vi.fn(),
    refresh: vi.fn(),
    dismissJob: vi.fn(),
    dismissingJobIds: new Set(),
    dismissError: null,
});

describe('SchoolJobsWindow', () => {
    it('shows the jobs page, email and stored description when a job URL is missing', () => {
        render(<SchoolJobsWindow initialPosition={{ x: 0, y: 0 }} schoolData={schoolData()} />);

        expect(screen.getByText(JOB.description_snippet)).toBeTruthy();
        expect(screen.getByRole('link', { name: 'dashboard.schoolJobs.openPortal' }).getAttribute('href'))
            .toBe(SCHOOL.jobs_page_url);
        expect(screen.getByRole('link', { name: 'dashboard.schoolJobs.emailContact' }).getAttribute('href'))
            .toContain(`mailto:${SCHOOL.contact_email}`);
        expect(screen.queryByRole('link', { name: 'dashboard.schoolJobs.viewOffer' })).toBeNull();
    });

    it('offers a persistent discard action for each job', () => {
        const data = schoolData();
        render(<SchoolJobsWindow initialPosition={{ x: 0, y: 0 }} schoolData={data} />);

        fireEvent.click(screen.getByRole('button', { name: 'dashboard.schoolJobs.discard' }));

        expect(data.dismissJob).toHaveBeenCalledWith(JOB.id);
    });

    it('uses the individual offer instead of the generic jobs page when available', () => {
        const job = { ...JOB, url: 'https://school.ch/careers/it-manager' };
        render(<SchoolJobsWindow initialPosition={{ x: 0, y: 0 }} schoolData={schoolData(job)} />);

        expect(screen.getByRole('link', { name: 'dashboard.schoolJobs.viewOffer' }).getAttribute('href'))
            .toBe(job.url);
        expect(screen.queryByRole('link', { name: 'dashboard.schoolJobs.openPortal' })).toBeNull();
        expect(screen.getByRole('link', { name: 'dashboard.schoolJobs.emailContact' })).toBeTruthy();
    });

    it('oculta la tabla mientras actualiza los datos', () => {
        render(<SchoolJobsWindow
            initialPosition={{ x: 0, y: 0 }}
            schoolData={{ ...schoolData(), loading: true }}
        />);

        expect(screen.getByText('dashboard.schoolJobs.loading')).toBeInTheDocument();
        expect(screen.queryByRole('table')).not.toBeInTheDocument();
    });

    describe('buscador', () => {
        const LYCEE = { ...SCHOOL, id: 'school-2', name: 'Lycée Zürich' };
        const data = {
            ...schoolData(),
            schools: [SCHOOL, LYCEE],
            jobs: [JOB, { ...JOB, id: 'job-2', school_id: LYCEE.id, title: 'Développeur' }],
        };
        const search = (text) => {
            render(<SchoolJobsWindow initialPosition={{ x: 0, y: 0 }} schoolData={data} />);
            fireEvent.change(screen.getByRole('searchbox', { name: 'dashboard.schoolJobs.search' }), { target: { value: text } });
        };

        it.each([
            ['título, sin acentos ni mayúsculas', ' DEVELOPPEUR ', 'Développeur', 'IT Manager'],
            ['título, con acentos de más', 'mánager', 'IT Manager', 'Développeur'],
            ['colegio', 'lycee zurich', 'Développeur', 'IT Manager'],
        ])('filtra por %s', (_, text, found, hidden) => {
            search(text);
            expect(screen.getByText(found)).toBeTruthy();
            expect(screen.queryByText(hidden)).toBeNull();
        });

        it('si nada casa lo dice, y al borrar vuelve la lista entera', () => {
            search('plumber');
            expect(screen.getByText('dashboard.jobBoard.noMatch')).toBeTruthy();
            expect(screen.queryByRole('table')).toBeNull();
            fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
            expect(screen.getByText('IT Manager')).toBeTruthy();
            expect(screen.getByText('Développeur')).toBeTruthy();
        });
    });
});
