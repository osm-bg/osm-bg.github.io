import queryOverpass from '@derhuerst/query-overpass';
import dotenv from 'dotenv';
dotenv.config();

class itemFilter {
    type: 'node' | 'way' | 'relation' | 'nwr' | 'nw'
    includeTags?: Record<string, string>
    includeKeys?: string[]
    excludeTags?: Record<string, string>
    excludeKeys?: string[]
}

const overpassOptions = {
    endpoint: process.env.OVERPASS_API_ENDPOINT,
};

function roundToDigits(number: number, digits: number): number {
    const factor = Math.pow(10, digits);
    return Math.round(number * factor) / factor;
}

export function roundTo5Digits(number) {
    return roundToDigits(number, 5);
}

async function executeOverpassQuery(query: string): Promise<any> {
    return await fetch(overpassOptions.endpoint, {
        method: 'POST',
        body: query,
    })
    .then(res => res.json())
    .then(data => data.elements);
}

export async function queryOverpassWithFilters(
    filters: itemFilter[],
    options: {
        area?: string,
        out?: string,
        afterQuery?: string
    } = { area: 'България', out: 'center'}
): Promise<any> {
    const filterStrings: string[] = [];
    for (const filter of filters) {
        const includeTags = filter.includeTags?.map(([key, value]) => `["${key}"="${value}"]`).join('') || '';
        const includeKeys = filter.includeKeys?.map(key => `["${key}"]`).join('') || '';
        const excludeTags = filter.excludeTags?.map(([key, value]) => `["${key}"!="${value}"]`).join('') || '';
        const excludeKeys = filter.excludeKeys?.map(key => `["${key}"!="${key}"]`).join('') || '';
        filterStrings.push(`${filter.type}(area.searchArea)${includeTags}${includeKeys}${excludeTags}${excludeKeys};`);
    }
    if (!options.afterQuery) {
        options.afterQuery = '';
    }
    const query = `
        [out:json][timeout:25];
        area["name"="${options.area}"]->.searchArea;
        (
            ${filterStrings.join('\n            ')}
        );
        ${options.afterQuery}
        out ${options.out};
    `;
    console.log(`Query: ${query}`);
    return await executeOverpassQuery(query);
}




export async function queryOverpassWithCustomQuery(customQuery: string, options: { area?: string } = {}): Promise<any> {
    const query = `
        [out:json][timeout:25];
        area["name"="${options.area}"]->.searchArea;
        ${customQuery}
    `;
    console.log(`Query: ${query}`);
    return await executeOverpassQuery(query);
}
