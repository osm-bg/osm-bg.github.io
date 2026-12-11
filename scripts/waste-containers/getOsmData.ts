import { queryOverpassWithFilters } from '../utils.ts';
import fs from 'fs';

function getData() {
    const filters = [
        {
            type: 'node',
            includeTags: [
                ['amenity', 'waste_disposal'],
            ],
            excludeTags: [
                ['access', 'private'],
            ]
        },
        {
            type: 'node',
            includeTags: [
                ['amenity', 'recycling'],
            ],
            excludeTags: [
                ['access', 'private'],
            ]
        },
        {
            type: 'node',
            includeTags: [
                ['amenity', 'vending_machine'],
                ['vending', 'bottle_return']
            ]
        }
    ]
    return queryOverpassWithFilters(filters);
}

function hasRecyclingTags(tags, target_keys, all_must_exist = true) {
    function accepts(type) {
        const key = `recycling:${type}`;
        const value = tags[key] ?? false;
        const truthy_values = ['yes', 'only'];
        return truthy_values.includes(value);
    }
    if(all_must_exist) {
        return target_keys.every(type => accepts(type));
    }
    return target_keys.some(type => accepts(type));
}

function preprocess_osm_data(data) {
    for(const item of data) {
        item.coords = [item.lat, item.lon];
        delete item.lat;
        delete item.lon;
        if(item.tags.amenity === 'recycling' && !item.tags.recycling_type) {
            item.cat = 'unknown_type';
            continue;
        }

        if(item.tags.amenity === 'vending_machine' && item.tags.vending === 'bottle_return') {
            item.cat = 'bottle_return_machine';
        }
        else if(item.tags.amenity === 'waste_disposal') {
            item.cat = 'waste_disposal';
        }
        else if(hasRecyclingTags(item.tags, ['clothes', 'shoes'], false)) {
            item.cat = 'clothes_recycling';
        }
        else if(hasRecyclingTags(item.tags, ['electrical_appliances'])) {
            item.cat = 'electronic_recycling';
        }
        else if(hasRecyclingTags(item.tags, ['batteries'])) {
            item.cat = 'battery_recycling';
        }
        else if(hasRecyclingTags(item.tags, ['plastic_packaging', 'metal_packaging', 'paper_packaging', 'glass_bottles', 'pet_drink_bottles'], false)) {
            item.cat = 'package_recycling';
        }
        else if(hasRecyclingTags(item.tags, ['cooking_oil'])) {
            item.cat = 'cooking_oil';
        }
        else if(hasRecyclingTags(item.tags, ['plastic_bottle_caps'])) {
            item.cat = 'plastic_caps';
        }
        else if(hasRecyclingTags(item.tags, ['drugs'])) {
            item.cat = 'drugs';
        }
        else {
            item.cat = 'unknown_waste';
        }
    }
    console.log(`Done. Processed ${data.length} items.`);
}

function in_bbox(coords, bbox) {
    return bbox.min_lat <= coords[0] && coords[0] <= bbox.max_lat &&
           bbox.min_lon <= coords[1] && coords[1] <= bbox.max_lon;
}

function find_points_in_bbox(points, group, threshold_meters) {
    const meter_to_deg_simple = 0.0000089; // Approximation: 1 meter ~ 0.0000089 degrees
    const threshold_deg = threshold_meters * meter_to_deg_simple;
    const bbox = {
        min_lat: Math.min(...group.map(p => p.coords[0])) - threshold_deg,
        max_lat: Math.max(...group.map(p => p.coords[0])) + threshold_deg,
        min_lon: Math.min(...group.map(p => p.coords[1])) - threshold_deg,
        max_lon: Math.max(...group.map(p => p.coords[1])) + threshold_deg,
    };
    return points.filter(p => !p.visited && in_bbox(p.coords, bbox));
}

function group_close_points(points, threshold_meters) {
    console.log("Grouping close points...");
    const groups = [];
    while(true) {
        const group = {
            containers: [points.find(p => !p.visited)]
        }
        if(!group.containers[0]) break; // No unvisited points left
        group.containers[0].visited = true;
        let prev_group_size = 0;
        let curr_group_size = group.containers.length;
        while(prev_group_size !== curr_group_size) {
            group.containers.push(...find_points_in_bbox(points, group.containers, threshold_meters));
            prev_group_size = curr_group_size;
            curr_group_size = group.containers.length;
            for(const p of group.containers) {
                if(!p.visited) {
                    p.visited = true;
                }
            }
        }
        group.containers.sort((a, b) => a.coords[0] - b.coords[0] || a.coords[1] - b.coords[1]);
        groups.push(group);
        if(group.containers.length > 2) {
            console.log(`Formed group ${groups.length} with ${group.containers.length} points.`);
            console.log(group.containers.map(p => p.id));
        }
    }
    for(const p of points) {
        delete p.visited;
    }
    console.log(`Done. Formed ${groups.length} groups.`);
    return groups;
}

function mergeCloseContainers(groups) {
    const mergeOnly = ['waste_disposal', 'package_recycling'];
    for (const group of groups) {
        for (const mergeCat of mergeOnly) {
            const containers = group.containers.filter(p => p.cat === mergeCat);
            if(containers.length <= 1) {
                continue;
            }
            const merged_container = {
                type: 'node',
                ids: containers.map(p => p.id),
                tags: {

                },
                cat: containers[0].cat,
                coords: [
                    containers.reduce((sum, p) => sum + p.coords[0], 0) / containers.length,
                    containers.reduce((sum, p) => sum + p.coords[1], 0) / containers.length
                ]
            };
            containers.forEach(p => {
                for(const [key, value] of Object.entries(p.tags)) {
                    if(!merged_container.tags[key]) {
                        merged_container.tags[key] = value;
                    }
                    else if(key.startsWith('count')) {
                        const existing_count = parseInt(merged_container.tags[key]) || 0;
                        const new_count = parseInt(value) || 0;
                        merged_container.tags[key] = (existing_count + new_count).toString();
                    }
                }
            });
            group.containers = group.containers.filter(p => p.cat !== mergeCat);
            group.containers.push(merged_container);
        }
    }
}

async function run() {
    const CONTAINER_MAX_MATCH_DISTANCE_METERS = 15;
    const osmData = await getData();
    preprocess_osm_data(osmData);
    const grouped_data = group_close_points(osmData, CONTAINER_MAX_MATCH_DISTANCE_METERS);
    mergeCloseContainers(grouped_data);
    const to_write = {
        date: new Date().toISOString(),
        data: grouped_data
    };
    fs.writeFileSync('src/routes/qa/waste-containers/waste-containers.json', JSON.stringify(to_write, null, 2));
}

run();
