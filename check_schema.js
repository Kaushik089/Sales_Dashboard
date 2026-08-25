const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://ockcoekjzowvjzsykurx.supabase.co';
const supabaseKey = 'sb_publishable_74EaJ5kInDBfnX_a-JtIOw_cnLiFD_O';
const supabase = createClient(supabaseUrl, supabaseKey);

async function checkSchema() {
    console.log("--- Products ---");
    const { data: p } = await supabase.from('products').select('*').limit(1);
    console.log(p);
    
    console.log("--- Destinations ---");
    const { data: d } = await supabase.from('destinations').select('*').limit(1);
    console.log(d);
    
    console.log("--- Customers ---");
    const { data: c } = await supabase.from('customers').select('*').limit(1);
    console.log(c);
}

checkSchema();
