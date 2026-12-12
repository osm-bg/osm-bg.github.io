import { queryOverpassWithFilters } from '../utils.ts';
import fs from 'fs';

function getData() {
    const filters = [
        {
            type: 'nwr',
            includeTags: [
                [ 'tourism', 'artwork' ]
            ]
        },
        {
            type: 'nwr',
            includeTags: [
                [ 'historic', 'memorial' ]
            ]
        },
        {
            type: 'nwr',
            includeTags: [
                [ 'historic', 'monument' ]
            ]
        },
        {
            type: 'nwr',
            includeKeys: [
                'ref:BG:rhm_sofia'
            ]
        }
    ];
    return queryOverpassWithFilters(filters, { area: 'Столична', out: 'center' });
}

function parseData(data: any) {
    console.log(`Found ${data.length} artworks, memorials, monuments and rhm_sofia references`);
    const relations = data.filter((element: any) => element.type === 'relation');
    for (const relation of relations) {
        const members = relation.members || [];
        for (const member of members) {
            if (member.type === 'node' || member.type === 'way') {
                const elementIndex = data.findIndex((element: any) => element.type === member.type && element.id === member.ref);
                if (elementIndex !== -1) {
                    data.splice(elementIndex, 1);
                }
            }
        }
    }
    return data.map((element: any) => {
        const name = element.tags.name;
        const lat = element.lat || (element.center && element.center.lat);
        const lon = element.lon || (element.center && element.center.lon);
        const osmType = element.type;
        const osmId = element.id;
        const tags = element.tags;
        const rhmId = element.tags['ref:BG:rhm_sofia'];
        return { name, lat, lon, osmType, osmId, tags, rhmId };
    });
}

async function run() {
    const rawData = await getData();
    const parsedData = parseData(rawData);
    const outDir = 'src/data/rhm-sofia'
    if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true })
    }
    const toWrite: OSMData = {
        pointInTime: new Date().toISOString(),
        data: parsedData
    };
    fs.writeFileSync(
        `${outDir}/osm-data.json`,
        JSON.stringify(toWrite, null, 2)
    )
}

run();
