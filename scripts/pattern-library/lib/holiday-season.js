function normalizeHay(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[_\-.]+/g, ' ');
}

function classifyHolidaySeasonFolder(stem) {
  const hay = normalizeHay(stem).replace(/\s+/g, '_');
  if (/(fourth_of_july|july_4|independence_day|4th_of_july)/.test(hay)) {
    return '4th of July';
  }
  if (/(valentine|valentines)/.test(hay)) return 'Love';
  if (/(halloween|spooky|thanksgiving|autumn_halloween|skeleton)/.test(hay)) {
    return 'Fall & Halloween';
  }
  if (/(easter|spring_bunny|spring_|st_patrick|st_patricks|shamrock|leprechaun)/.test(hay)) {
    return 'Spring & Summer';
  }
  if (
    /(christmas|xmas|noel|nativity|santa|advent|gothmas|hanukkah|new_year|new_years|12_days|twelve_days|winter_|holiday)/.test(
      hay
    )
  ) {
    return 'Winter & Christmas';
  }
  return 'Winter & Christmas';
}

module.exports = { classifyHolidaySeasonFolder, normalizeHay };
